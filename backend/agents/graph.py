from datetime import datetime, timezone
from typing import Any, Callable, Optional
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from agents.llm import propose_dag, propose_negotiation
from core.dag_validator import DAGValidationError, validate_and_harden_dag
from core.schemas import (
    NegotiationProposal,
    PolicyResult,
    ProposedDAG,
    WorkflowRequest,
    WorkflowState,
    compute_plan_hash,
)

MAX_PLANNER_RETRIES = 2
MAX_NEGOTIATION_LOOPS = 3


def _event(name: str, detail: dict[str, Any]) -> dict[str, Any]:
    return {
        "event": name,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "detail": detail,
    }


def build_workflow_graph(
    checkpointer: Any = None,
    planner_fn: Callable[[WorkflowRequest, Optional[str]], ProposedDAG] = propose_dag,
    negotiator_fn: Callable[[WorkflowRequest, str, list[dict]], NegotiationProposal] = propose_negotiation,
    resource_hold_fn: Optional[Callable[[WorkflowRequest], dict[str, Any]]] = None,
    policy_eval_fn: Optional[Callable[[WorkflowRequest], PolicyResult]] = None,
    saga_commit_fn: Optional[Callable[[str], None]] = None,
    saga_rollback_fn: Optional[Callable[[str], None]] = None,
):
    # Default safe local stubs until Ananya merges db/transactions.py & core/policy_engine.py
    def _default_hold(req: WorkflowRequest) -> dict[str, Any]:
        return {"ok": True, "soft_hold_id": f"hold-{req.request_id}", "alternatives": []}

    def _default_policy(req: WorkflowRequest) -> PolicyResult:
        if req.budget_amount > 50000:
            return PolicyResult(status="HITL_REQUIRED", required_approver="Principal", cited_clauses=["BYLAW-4.3"])
        if req.budget_amount > 25000:
            return PolicyResult(status="HITL_REQUIRED", required_approver="Dean", cited_clauses=["BYLAW-4.2"])
        if req.budget_amount > 10000:
            return PolicyResult(status="HITL_REQUIRED", required_approver="HOD", cited_clauses=["BYLAW-4.1"])
        return PolicyResult(status="APPROVED", cited_clauses=["BYLAW-4.0"])

    hold_fn = resource_hold_fn or _default_hold
    eval_fn = policy_eval_fn or _default_policy
    commit_fn = saga_commit_fn or (lambda hold_id: None)
    rollback_fn = saga_rollback_fn or (lambda hold_id: None)

    # --- Node 1: Constrained Planner + DAG Validator ---
    def planner_node(state: WorkflowState) -> WorkflowState:
        req = WorkflowRequest.model_validate(state["request"])
        retries = state.get("planner_retries", 0)
        events = list(state.get("audit_events", []))
        events.append(_event("planner_started", {"attempt": retries + 1}))

        try:
            proposed = planner_fn(req, state.get("planner_error"))
            order = validate_and_harden_dag(proposed, req)
            events.append(_event("planner_completed", {"order": [t.value for t in order]}))
            return {
                "execution_order": [t.value for t in order],
                "planner_error": None,
                "audit_events": events,
            }
        except DAGValidationError as exc:
            events.append(_event("planner_validation_failed", {"error": str(exc)}))
            return {
                "planner_retries": retries + 1,
                "planner_error": str(exc),
                "final_status": "FAILED_DAG_VALIDATION" if retries + 1 >= MAX_PLANNER_RETRIES else "RUNNING",
                "audit_events": events,
            }

    # --- Node 2: Resource & Concurrency Soft-Hold ---
    def resource_node(state: WorkflowState) -> WorkflowState:
        req = WorkflowRequest.model_validate(state["request"])
        events = list(state.get("audit_events", []))
        events.append(_event("resource_check_started", {"venue": req.venue_id, "date": req.event_date}))

        res = hold_fn(req)
        if res.get("ok"):
            events.append(_event("resource_soft_hold_acquired", {"soft_hold_id": res["soft_hold_id"]}))
            return {
                "soft_hold_id": res["soft_hold_id"],
                "resource_conflict": None,
                "audit_events": events,
            }

        conflict = res.get("conflict", "Resource unavailable")
        events.append(_event("resource_conflict_detected", {"conflict": conflict}))
        return {
            "soft_hold_id": None,
            "resource_conflict": conflict,
            "audit_events": events,
        }

    # --- Node 3: Neuro-Symbolic Policy Gatekeeper ---
    def policy_gate_node(state: WorkflowState) -> WorkflowState:
        req = WorkflowRequest.model_validate(state["request"])
        events = list(state.get("audit_events", []))

        result = eval_fn(req)
        plan_hash = compute_plan_hash({
            "request": req.model_dump(),
            "soft_hold_id": state.get("soft_hold_id"),
            "policy_status": result.status,
            "required_approver": result.required_approver,
        })

        events.append(_event("policy_evaluated", result.model_dump()))
        return {
            "policy_result": result.model_dump(),
            "plan_hash": plan_hash,
            "audit_events": events,
        }

    # --- Node 4: Bounded Negotiator (Max 3 Loops) ---
    def negotiator_node(state: WorkflowState) -> WorkflowState:
        req = WorkflowRequest.model_validate(state["request"])
        attempts = state.get("negotiation_attempts", 0) + 1
        events = list(state.get("audit_events", []))

        # Release any existing soft hold before mutating the plan
        if state.get("soft_hold_id"):
            rollback_fn(state["soft_hold_id"])
            events.append(_event("saga_hold_released_for_renegotiation", {"hold_id": state["soft_hold_id"]}))

        reason = state.get("resource_conflict") or str(state.get("policy_result", {}).get("violated_rules", []))
        events.append(_event("negotiation_started", {"attempt": attempts, "reason": reason}))

        proposal = negotiator_fn(req, reason, [])
        updated = req.model_copy(update={
            k: v for k, v in {
                "venue_id": proposal.new_venue_id,
                "event_date": proposal.new_event_date,
                "time_slot": proposal.new_time_slot,
                "budget_amount": proposal.new_budget_amount,
            }.items() if v is not None
        })

        events.append(_event("negotiation_proposed", proposal.model_dump()))
        return {
            "request": updated.model_dump(),
            "soft_hold_id": None,
            "resource_conflict": None,
            "negotiation_attempts": attempts,
            "audit_events": events,
        }

    # --- Node 5: Execution + HITL Pause + Saga Rollback ---
    def execution_hitl_node(state: WorkflowState) -> WorkflowState:
        policy = PolicyResult.model_validate(state["policy_result"])
        hold_id = state.get("soft_hold_id")
        events = list(state.get("audit_events", []))

        if policy.status == "HITL_REQUIRED":
            events.append(_event("hitl_required", {
                "approver": policy.required_approver,
                "plan_hash": state["plan_hash"],
                "cited_clauses": policy.cited_clauses,
            }))
            # Graph pauses here and persists state via PostgresSaver
            decision = interrupt({
                "required_approver": policy.required_approver,
                "plan_hash": state["plan_hash"],
                "request": state["request"],
                "cited_clauses": policy.cited_clauses,
            })

            # Verify plan_hash binding so stale approvals cannot commit mutated plans
            if decision.get("plan_hash") != state["plan_hash"]:
                if hold_id:
                    rollback_fn(hold_id)
                events.append(_event("saga_rollback_completed", {"reason": "plan_hash_mismatch"}))
                return {"final_status": "REJECTED_STALE_PLAN", "hitl_decision": decision, "audit_events": events}

            if not decision.get("approved", False):
                if hold_id:
                    rollback_fn(hold_id)
                events.append(_event("saga_rollback_completed", {"reason": "hitl_rejected", "actor": decision.get("actor")}))
                return {"final_status": "REJECTED_BY_HITL", "hitl_decision": decision, "audit_events": events}

        if hold_id:
            commit_fn(hold_id)
        events.append(_event("workflow_committed", {"hold_id": hold_id}))
        return {"final_status": "APPROVED_AND_COMMITTED", "audit_events": events}

    # --- Conditional Routers ---
    def route_after_planner(state: WorkflowState) -> str:
        if state.get("planner_error"):
            return "planner" if state.get("planner_retries", 0) < MAX_PLANNER_RETRIES else END
        return "resource"

    def route_after_resource(state: WorkflowState) -> str:
        if state.get("resource_conflict"):
            return "negotiator" if state.get("negotiation_attempts", 0) < MAX_NEGOTIATION_LOOPS else END
        return "policy_gate"

    def route_after_policy(state: WorkflowState) -> str:
        status = state["policy_result"]["status"]
        if status == "BLOCKED":
            if state.get("negotiation_attempts", 0) < MAX_NEGOTIATION_LOOPS:
                return "negotiator"
            # Max loops exhausted -> clean rollback before exit
            if state.get("soft_hold_id"):
                rollback_fn(state["soft_hold_id"])
            return END
        return "execution_hitl"

    builder = StateGraph(WorkflowState)
    builder.add_node("planner", planner_node)
    builder.add_node("resource", resource_node)
    builder.add_node("policy_gate", policy_gate_node)
    builder.add_node("negotiator", negotiator_node)
    builder.add_node("execution_hitl", execution_hitl_node)

    builder.add_edge(START, "planner")
    builder.add_conditional_edges("planner", route_after_planner, {"planner": "planner", "resource": "resource", END: END})
    builder.add_conditional_edges("resource", route_after_resource, {"negotiator": "negotiator", "policy_gate": "policy_gate", END: END})
    builder.add_conditional_edges("policy_gate", route_after_policy, {"negotiator": "negotiator", "execution_hitl": "execution_hitl", END: END})
    builder.add_edge("negotiator", "resource")
    builder.add_edge("execution_hitl", END)

    return builder.compile(checkpointer=checkpointer or MemorySaver())