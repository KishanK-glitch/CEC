from datetime import datetime, timezone
from typing import Any, Callable, Generator, Optional

from langgraph.checkpoint.memory import MemorySaver
from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from agents.llm import propose_dag, propose_negotiation
from core.dag_validator import DAGValidationError, validate_and_harden_dag
from core.schemas import (
    NegotiationProposal,
    PolicyResult,
    ProposedDAG,
    WorkflowRequest,
    WorkflowState,
    compute_plan_hash,
    canonical_plan_json,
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
                "alternatives": res.get("alternatives", []),
                "audit_events": events,
            }

        conflict = res.get("conflict", "Resource unavailable")
        events.append(_event("resource_conflict_detected", {"conflict": conflict}))
        return {
            "soft_hold_id": None,
            "resource_conflict": conflict,
            "alternatives": res.get("alternatives", []),
            "audit_events": events,
        }

    # --- Node 3: Neuro-Symbolic Policy Gatekeeper ---
    def policy_gate_node(state: WorkflowState) -> WorkflowState:
        req = WorkflowRequest.model_validate(state["request"])
        events = list(state.get("audit_events", []))

        result = eval_fn(req)
        plan = {
            "request": req.model_dump(),
            "steps": [{"order": i + 1, "task": t} for i, t in enumerate(state.get("execution_order", []))],
            "soft_hold_id": state.get("soft_hold_id"),
            "policy_status": result.status,
            "required_approver": result.required_approver,
            "cited_clauses": result.cited_clauses,
        }
        plan_canonical = canonical_plan_json(plan)
        plan_hash = compute_plan_hash(plan)

        events.append(_event("policy_evaluated", result.model_dump()))
        return {
            "policy_result": result.model_dump(),
            "plan": plan,
            "plan_canonical": plan_canonical,
            "plan_hash": plan_hash,
            "audit_events": events,
        }

    # --- Node 4: Bounded Negotiator (Max 3 Loops) ---
    def negotiator_node(state: WorkflowState) -> WorkflowState:
        req = WorkflowRequest.model_validate(state["request"])
        attempts = state.get("negotiation_attempts", 0) + 1
        events = list(state.get("audit_events", []))

        if state.get("soft_hold_id"):
            rollback_fn(state["soft_hold_id"])
            events.append(_event("saga_hold_released_for_renegotiation", {"hold_id": state["soft_hold_id"]}))

        reason = state.get("resource_conflict") or str(state.get("policy_result", {}).get("violated_rules", []))
        events.append(_event("negotiation_started", {"attempt": attempts, "reason": reason}))

        proposal = negotiator_fn(req, reason, state.get("alternatives", []))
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
            decision = interrupt({
                "required_approver": policy.required_approver,
                "plan_hash": state["plan_hash"],
                "plan": state.get("plan"),
                "plan_canonical": state.get("plan_canonical"),
                "request": state["request"],
                "cited_clauses": policy.cited_clauses,
            })

            if decision.get("plan_hash") != state["plan_hash"]:
                if hold_id:
                    rollback_fn(hold_id)
                events.append(_event("saga_rollback_completed", {"reason": "stale_plan_hash", "actor": decision.get("actor"), "comment": decision.get("comment")}))
                return {"final_status": "REJECTED_STALE_PLAN", "hitl_decision": decision, "audit_events": events}

            if not decision.get("approved", False):
                if hold_id:
                    rollback_fn(hold_id)
                events.append(_event("saga_rollback_completed", {"reason": "hitl_rejected", "hold_id": hold_id, "actor": decision.get("actor"), "comment": decision.get("comment")}))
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


# --- PostgresSaver & SSE Streaming Helpers (Called by FastAPI main.py) ---

def init_postgres_checkpointer(db_url: str) -> tuple[PostgresSaver, ConnectionPool]:
    """Initialize LangGraph PostgresSaver safely for Neon/Supabase pooled connections."""
    pool = ConnectionPool(
        conninfo=db_url,
        min_size=1,
        max_size=10,
        max_idle=120,
        max_lifetime=300,
        check=getattr(ConnectionPool, "check_connection", None),
        kwargs={
            "autocommit": True,
            "prepare_threshold": 0,  # Required for Neon/Supabase PgBouncer poolers
            "row_factory": dict_row,
            "keepalives": 1,
            "keepalives_idle": 30,
            "keepalives_interval": 10,
            "keepalives_count": 5,
        },
    )
    checkpointer = PostgresSaver(pool)
    checkpointer.setup()
    return checkpointer, pool

def _derive_status(node_name: str, update: dict[str, Any]) -> str:
    if node_name == "__interrupt__":
        return "HITL_WAITING"
    final = update.get("final_status")
    if final == "APPROVED_AND_COMMITTED":
        return "COMPLETED"
    if final in ("REJECTED_BY_HITL", "REJECTED_STALE_PLAN"):
        return "ROLLED_BACK"
    if final == "FAILED_DAG_VALIDATION" or update.get("resource_conflict"):
        return "BLOCKED"
    policy = update.get("policy_result") or {}
    if policy.get("status") == "BLOCKED":
        return "BLOCKED"
    if policy.get("status") == "HITL_REQUIRED":
        return "HITL_WAITING"
    return "RUNNING"


def _extract_stream_events(
    thread_id: str, chunk: dict[str, Any], emitted_count: int
) -> tuple[list[dict[str, Any]], int]:
    """Converts a LangGraph stream chunk into API_CONTRACT.md SSE event dicts."""
    out: list[dict[str, Any]] = []
    for node_name, payload in chunk.items():
        if node_name == "__interrupt__":
            interrupt_data = payload[0].value if payload else {}
            out.append({
                "thread_id": thread_id,
                "node": "execution_hitl",
                "event": "hitl_required",
                "status": "HITL_WAITING",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "detail": interrupt_data,
            })
            continue

        if not isinstance(payload, dict):
            continue

        all_events = payload.get("audit_events", [])
        new_events = all_events[emitted_count:]
        emitted_count = len(all_events)
        status = _derive_status(node_name, payload)

        for ev in new_events:
            out.append({
                "thread_id": thread_id,
                "node": node_name,
                "event": ev["event"],
                "status": status,
                "timestamp": ev["timestamp"],
                "detail": ev["detail"],
            })
    return out, emitted_count


def stream_workflow(
    graph: Any,
    req: WorkflowRequest,
    on_event: Optional[Callable[[dict[str, Any]], None]] = None,
) -> Generator[dict[str, Any], None, None]:
    """Starts a new workflow and yields API_CONTRACT.md events live per node."""
    thread_id = req.request_id
    cfg = {"configurable": {"thread_id": thread_id}}
    emitted = 0

    for chunk in graph.stream({"request": req.model_dump()}, config=cfg, stream_mode="updates"):
        events, emitted = _extract_stream_events(thread_id, chunk, emitted)
        for ev in events:
            if on_event:
                on_event(ev)
            yield ev


def resume_workflow_stream(
    graph: Any,
    thread_id: str,
    approved: bool,
    actor: str,
    plan_hash: str,
    comment: str = "",
    on_event: Optional[Callable[[dict[str, Any]], None]] = None,
) -> Generator[dict[str, Any], None, None]:
    """Resumes a paused HITL workflow and yields commit or Saga rollback events."""
    cfg = {"configurable": {"thread_id": thread_id}}
    snapshot = graph.get_state(cfg)
    emitted = len((snapshot.values or {}).get("audit_events", []))

    resume_cmd = Command(resume={
        "approved": approved,
        "actor": actor,
        "plan_hash": plan_hash,
        "comment": comment,
    })

    for chunk in graph.stream(resume_cmd, config=cfg, stream_mode="updates"):
        events, emitted = _extract_stream_events(thread_id, chunk, emitted)
        for ev in events:
            if on_event:
                on_event(ev)
            yield ev


def get_workflow_interrupt(graph: Any, thread_id: str) -> Optional[dict[str, Any]]:
    """Returns pending HITL interrupt payload for a thread_id, or None if not paused."""
    cfg = {"configurable": {"thread_id": thread_id}}
    snapshot = graph.get_state(cfg)
    values = snapshot.values or {}
    for task in getattr(snapshot, "tasks", []) or []:
        if getattr(task, "interrupts", None):
            payload = dict(task.interrupts[0].value)
            plan = payload.get("plan") or values.get("plan")
            plan_canonical = payload.get("plan_canonical") or values.get("plan_canonical")
            if plan and not plan_canonical:
                plan_canonical = canonical_plan_json(plan)
            if plan is not None:
                payload["plan"] = plan
            if plan_canonical is not None:
                payload["plan_canonical"] = plan_canonical
            return {
                "thread_id": thread_id,
                **payload,
            }
    return None