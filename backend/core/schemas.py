import hashlib
import json
from enum import Enum
from typing import Any, Literal, Optional, TypedDict
from pydantic import BaseModel, Field


class TaskType(str, Enum):
    CHECK_VENUE = "CHECK_VENUE"
    CHECK_BUDGET = "CHECK_BUDGET"
    VERIFY_ACADEMIC_CALENDAR = "VERIFY_ACADEMIC_CALENDAR"
    FIRE_SAFETY_CHECK = "FIRE_SAFETY_CHECK"
    POLICY_GATE = "POLICY_GATE"
    REQUEST_HITL = "REQUEST_HITL"
    EXECUTE_BOOKING = "EXECUTE_BOOKING"


class DAGNode(BaseModel):
    task: TaskType
    depends_on: list[TaskType] = Field(default_factory=list)
    reason: str = ""


class ProposedDAG(BaseModel):
    nodes: list[DAGNode]


class WorkflowRequest(BaseModel):
    request_id: str
    requester_role: str = "Student"
    department: str
    event_title: str
    raw_text: str
    venue_id: str
    event_date: str        # YYYY-MM-DD
    time_slot: str         # e.g. "10:00-13:00"
    headcount: int = Field(gt=0)
    budget_amount: float = Field(ge=0)


class PolicyResult(BaseModel):
    status: Literal["APPROVED", "HITL_REQUIRED", "BLOCKED"]
    required_approver: Optional[Literal["HOD", "Dean", "Principal"]] = None
    violated_rules: list[str] = Field(default_factory=list)
    cited_clauses: list[str] = Field(default_factory=list)
    fail_closed_reason: Optional[str] = None


class NegotiationProposal(BaseModel):
    new_venue_id: Optional[str] = None
    new_event_date: Optional[str] = None
    new_time_slot: Optional[str] = None
    new_budget_amount: Optional[float] = None
    rationale: str


def compute_plan_hash(plan_payload: dict[str, Any]) -> str:
    """Deterministic SHA-256 hash used to bind HITL approvals to an immutable plan."""
    canonical = json.dumps(plan_payload, sort_keys=True, default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class WorkflowState(TypedDict, total=False):
    request: dict[str, Any]
    execution_order: list[str]
    planner_retries: int
    planner_error: Optional[str]
    soft_hold_id: Optional[str]
    resource_conflict: Optional[str]
    policy_result: Optional[dict[str, Any]]
    negotiation_attempts: int
    plan_hash: Optional[str]
    hitl_decision: Optional[dict[str, Any]]
    final_status: str
    audit_events: list[dict[str, Any]]