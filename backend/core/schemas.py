import hashlib
import json
import math
import re
from datetime import datetime
from enum import Enum
from typing import Any, Literal, Optional, TypedDict

from pydantic import BaseModel, Field, field_validator

_TIME_SLOT_RE = re.compile(r"^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$")


def _validate_iso_date(value: str) -> str:
    cleaned = value.strip()
    try:
        parsed = datetime.strptime(cleaned, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError("event_date must be a valid YYYY-MM-DD date") from exc
    return parsed.strftime("%Y-%m-%d")


def _validate_time_slot(value: str) -> str:
    match = _TIME_SLOT_RE.match(value)
    if not match:
        raise ValueError("time_slot must follow HH:MM-HH:MM format (e.g. '10:00-13:00')")

    sh, sm, eh, em = (int(part) for part in match.groups())
    if not (0 <= sh <= 23 and 0 <= sm <= 59 and 0 <= eh <= 23 and 0 <= em <= 59):
        raise ValueError("time_slot contains out-of-range hours or minutes")
    if (sh, sm) >= (eh, em):
        raise ValueError("time_slot start time must be strictly earlier than end time")

    return f"{sh:02d}:{sm:02d}-{eh:02d}:{em:02d}"


def _validate_finite_non_negative(value: float) -> float:
    if not math.isfinite(value) or value < 0:
        raise ValueError("budget_amount must be a finite, non-negative number")
    return value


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
    nodes: list[DAGNode] = Field(min_length=1)


class WorkflowRequest(BaseModel):
    request_id: str = Field(min_length=1)
    requester_role: str = Field(default="Student", min_length=1)
    department: str = Field(min_length=1)
    event_title: str = Field(min_length=1)
    raw_text: str = Field(min_length=1)
    venue_id: str = Field(min_length=1)
    event_date: str  # YYYY-MM-DD
    time_slot: str   # HH:MM-HH:MM
    headcount: int = Field(gt=0)
    budget_amount: float = Field(ge=0, allow_inf_nan=False)

    @field_validator("request_id", "requester_role", "department", "event_title", "raw_text", "venue_id")
    @classmethod
    def _strip_non_empty(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace")
        return cleaned

    @field_validator("event_date")
    @classmethod
    def _check_event_date(cls, v: str) -> str:
        return _validate_iso_date(v)

    @field_validator("time_slot")
    @classmethod
    def _check_time_slot(cls, v: str) -> str:
        return _validate_time_slot(v)

    @field_validator("budget_amount")
    @classmethod
    def _check_budget_amount(cls, v: float) -> float:
        return _validate_finite_non_negative(v)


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
    new_budget_amount: Optional[float] = Field(default=None, ge=0, allow_inf_nan=False)
    rationale: str = Field(min_length=1)

    @field_validator("new_venue_id")
    @classmethod
    def _check_new_venue(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @field_validator("new_event_date")
    @classmethod
    def _check_new_date(cls, v: Optional[str]) -> Optional[str]:
        return None if v is None else _validate_iso_date(v)

    @field_validator("new_time_slot")
    @classmethod
    def _check_new_slot(cls, v: Optional[str]) -> Optional[str]:
        return None if v is None else _validate_time_slot(v)

    @field_validator("new_budget_amount")
    @classmethod
    def _check_new_budget(cls, v: Optional[float]) -> Optional[float]:
        return None if v is None else _validate_finite_non_negative(v)


def canonical_plan_json(plan_payload: dict[str, Any]) -> str:
    """Canonical string that is hashed AND sent to the frontend verbatim."""
    return json.dumps(plan_payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def compute_plan_hash(plan_payload: dict[str, Any]) -> str:
    return hashlib.sha256(canonical_plan_json(plan_payload).encode("utf-8")).hexdigest()


class WorkflowState(TypedDict, total=False):
    plan: Optional[dict[str, Any]]
    plan_canonical: Optional[str]
    alternatives: list[dict[str, Any]]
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