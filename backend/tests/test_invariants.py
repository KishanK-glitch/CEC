import pytest
from langgraph.types import Command

from agents.graph import MAX_NEGOTIATION_LOOPS, build_workflow_graph
from core.dag_validator import DAGValidationError, validate_and_harden_dag
from core.schemas import (
    DAGNode,
    NegotiationProposal,
    PolicyResult,
    ProposedDAG,
    TaskType,
    WorkflowRequest,
    compute_plan_hash,
)


def _sample_req(**overrides) -> WorkflowRequest:
    base = dict(
        request_id="req-001",
        department="AIML",
        event_title="Agentic AI Workshop",
        raw_text="Book auditorium for 500 students tomorrow",
        venue_id="MAIN_AUDITORIUM",
        event_date="2026-12-20",
        time_slot="10:00-13:00",
        headcount=500,
        budget_amount=18000.0,
    )
    base.update(overrides)
    return WorkflowRequest(**base)


def test_dag_rejects_cycle():
    req = _sample_req()
    cyclic = ProposedDAG(nodes=[
        DAGNode(task=TaskType.CHECK_VENUE, depends_on=[TaskType.CHECK_BUDGET]),
        DAGNode(task=TaskType.CHECK_BUDGET, depends_on=[TaskType.CHECK_VENUE]),
    ])
    with pytest.raises(DAGValidationError, match="cycle"):
        validate_and_harden_dag(cyclic, req)


def test_dag_injects_mandatory_fire_safety_and_gate():
    req = _sample_req(headcount=350, budget_amount=5000.0)
    minimal = ProposedDAG(nodes=[DAGNode(task=TaskType.CHECK_VENUE)])
    order = validate_and_harden_dag(minimal, req)

    assert TaskType.FIRE_SAFETY_CHECK in order
    assert TaskType.VERIFY_ACADEMIC_CALENDAR in order
    assert TaskType.CHECK_BUDGET in order
    assert order.index(TaskType.FIRE_SAFETY_CHECK) < order.index(TaskType.POLICY_GATE)
    assert order.index(TaskType.POLICY_GATE) < order.index(TaskType.EXECUTE_BOOKING)


def test_negotiation_loop_is_strictly_bounded():
    rollback_calls = []

    def always_blocked(_req: WorkflowRequest) -> PolicyResult:
        return PolicyResult(status="BLOCKED", violated_rules=["EXAM_BLACKOUT"])

    def dummy_planner(_req, _err):
        return ProposedDAG(nodes=[DAGNode(task=TaskType.CHECK_VENUE)])

    def dummy_negotiator(_req, _reason, _alts):
        return NegotiationProposal(new_event_date="2026-12-21", rationale="Shift by 1 day")

    graph = build_workflow_graph(
        planner_fn=dummy_planner,
        negotiator_fn=dummy_negotiator,
        policy_eval_fn=always_blocked,
        saga_rollback_fn=lambda hid: rollback_calls.append(hid),
    )

    out = graph.invoke(
        {"request": _sample_req().model_dump()},
        config={"configurable": {"thread_id": "t-bounded"}},
    )
    assert out["negotiation_attempts"] == MAX_NEGOTIATION_LOOPS
    assert len(rollback_calls) >= 1


def test_hitl_rejection_triggers_saga_rollback_and_checks_plan_hash():
    rolled_back = []

    def dummy_planner(_req, _err):
        return ProposedDAG(nodes=[DAGNode(task=TaskType.CHECK_VENUE)])

    graph = build_workflow_graph(
        planner_fn=dummy_planner,
        saga_rollback_fn=lambda hid: rolled_back.append(hid),
    )

    cfg = {"configurable": {"thread_id": "t-hitl-reject"}}
    # Budget 18,000 triggers HOD HITL pause
    paused = graph.invoke({"request": _sample_req(budget_amount=18000.0).model_dump()}, config=cfg)
    assert "__interrupt__" in paused

    plan_hash = paused["plan_hash"]
    resumed = graph.invoke(
        Command(resume={"approved": False, "actor": "HOD_DEMO", "plan_hash": plan_hash}),
        config=cfg,
    )
    assert resumed["final_status"] == "REJECTED_BY_HITL"
    assert rolled_back == ["hold-req-001"]


def test_plan_hash_detects_tampering():
    h1 = compute_plan_hash({"budget": 10000, "venue": "A"})
    h2 = compute_plan_hash({"budget": 50000, "venue": "A"})
    assert h1 != h2