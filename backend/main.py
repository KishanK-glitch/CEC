import asyncio
import json
import logging
import os
import uuid
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from agents.graph import (
    build_workflow_graph,
    get_workflow_interrupt,
    init_postgres_checkpointer,
    resume_workflow_stream,
    stream_workflow,
)
from agents.llm import propose_dag, propose_negotiation
from core.policy_engine import evaluate_policy, sync_bylaws_to_db
from core.schemas import DAGNode, NegotiationProposal, ProposedDAG, TaskType, WorkflowRequest
from db.database import DATABASE_URL, close_pool, get_conn, init_db, open_pool, seed_db
from db.transactions import acquire_resource_hold, log_audit_event, saga_commit, saga_rollback

load_dotenv()

DEMO_MODE = os.getenv("DEMO_MODE", "true").strip().lower() == "true"

DEMO_USERS = {
    "Student": {"role": "Student", "rank": 0},
    "TG": {"role": "TG", "rank": 1},
    "CA": {"role": "CA", "rank": 2},
    "HOD": {"role": "HOD", "rank": 3},
    "Dean": {"role": "Dean", "rank": 4},
    "Principal": {"role": "Principal", "rank": 5},
}

# --- Global Runtime State ---
workflow_graph: Any = None
checkpointer_pool: Any = None
active_threads: set[str] = set()
event_history: deque[dict[str, Any]] = deque(maxlen=200)
sse_subscribers: set[asyncio.Queue] = set()
main_loop: Optional[asyncio.AbstractEventLoop] = None


def broadcast_event(event: dict[str, Any]) -> None:
    """Thread-safe push from LangGraph worker threads to all connected SSE clients."""
    event_history.append(event)
    if main_loop and not main_loop.is_closed():
        for q in list(sse_subscribers):
            main_loop.call_soon_threadsafe(q.put_nowait, event)


def _persist_and_broadcast(ev: dict[str, Any]) -> None:
    try:
        log_audit_event(
            request_id=ev.get("thread_id", "SYSTEM"),
            node_name=ev.get("node", "SYSTEM"),
            status=ev.get("status", "RUNNING"),
            message=ev.get("event", "step_update"),
            metadata=ev.get("detail", {}),
        )
    except Exception:
        logging.getLogger("uvicorn.error").exception(
            "Failed to persist audit event %s for request %s",
            ev.get("event", "step_update"),
            ev.get("thread_id", "SYSTEM"),
        )
    broadcast_event(ev)


def _resilient_planner(req: WorkflowRequest, prev_error: Optional[str] = None) -> ProposedDAG:
    """Calls Gemini planner first; falls back cleanly if Gemini returns 503/429."""
    try:
        return propose_dag(req, prev_error)
    except Exception:
        return ProposedDAG(
            nodes=[
                DAGNode(task=TaskType.CHECK_VENUE, depends_on=[], reason="Verify venue lock"),
                DAGNode(task=TaskType.CHECK_BUDGET, depends_on=[], reason="Verify budget freeze"),
                DAGNode(task=TaskType.VERIFY_ACADEMIC_CALENDAR, depends_on=[], reason="Check exam blackouts"),
                DAGNode(task=TaskType.FIRE_SAFETY_CHECK, depends_on=[TaskType.CHECK_VENUE], reason="Verify capacity"),
                DAGNode(
                    task=TaskType.POLICY_GATE,
                    depends_on=[
                        TaskType.CHECK_VENUE,
                        TaskType.CHECK_BUDGET,
                        TaskType.VERIFY_ACADEMIC_CALENDAR,
                        TaskType.FIRE_SAFETY_CHECK,
                    ],
                    reason="Evaluate Tier-1/Tier-2 bylaws",
                ),
                DAGNode(task=TaskType.REQUEST_HITL, depends_on=[TaskType.POLICY_GATE], reason="Escalate if required"),
                DAGNode(task=TaskType.EXECUTE_BOOKING, depends_on=[TaskType.REQUEST_HITL], reason="Commit booking"),
            ]
        )


def _resilient_negotiator(req: WorkflowRequest, reason: str, alts: list[dict]) -> NegotiationProposal:
    """Calls Gemini negotiator first; falls back deterministically on 503/429."""
    try:
        return propose_negotiation(req, reason, alts)
    except Exception:
        alt_venue = (
            alts[0]["venue_id"]
            if alts
            else ("MAIN_AUDITORIUM" if req.venue_id != "MAIN_AUDITORIUM" else "SEM_HALL_B")
        )
        return NegotiationProposal(
            new_venue_id=alt_venue,
            new_event_date="2026-12-23" if "blackout" in reason.lower() else req.event_date,
            new_time_slot="14:00-17:00" if req.time_slot == "10:00-13:00" else "10:00-13:00",
            rationale="Fallback deterministic renegotiation triggered due to upstream LLM 503.",
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    global workflow_graph, checkpointer_pool, main_loop
    main_loop = asyncio.get_running_loop()

    open_pool()
    init_db()
    seed_db()
    sync_bylaws_to_db()

    checkpointer, checkpointer_pool = init_postgres_checkpointer(DATABASE_URL)
    workflow_graph = build_workflow_graph(
        checkpointer=checkpointer,
        planner_fn=_resilient_planner,
        negotiator_fn=_resilient_negotiator,
        resource_hold_fn=acquire_resource_hold,
        policy_eval_fn=evaluate_policy,
        saga_commit_fn=saga_commit,
        saga_rollback_fn=saga_rollback,
    )
    yield

    if checkpointer_pool is not None:
        checkpointer_pool.close()
    close_pool()


app = FastAPI(
    title="HST-01 Autonomous Institutional Workflow Engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Request / Payload Models ---
class SubmitRequestBody(BaseModel):
    request_id: Optional[str] = None
    requester_role: str = "Student"
    department: str
    event_title: str
    raw_text: str
    venue_id: str
    event_date: str
    time_slot: str
    headcount: int = Field(gt=0)
    budget_amount: float = Field(ge=0)


class HitlDecisionBody(BaseModel):
    plan_hash: str
    approved: Optional[bool] = None
    comment: str = ""
    actor: Optional[str] = None


def _resolve_actor(x_demo_role: Optional[str], body_actor: Optional[str]) -> str:
    actor = (x_demo_role or body_actor or "Student").strip()
    if DEMO_MODE and actor not in DEMO_USERS:
        raise HTTPException(
            status_code=403,
            detail=f"Invalid DEMO_MODE role '{actor}'. Allowed: {list(DEMO_USERS.keys())}",
        )
    return actor


def _enforce_approver_authority(actor: str, required_approver: Optional[str]) -> None:
    if not required_approver:
        return
    actor_rank = DEMO_USERS.get(actor, {}).get("rank", -1)
    req_rank = DEMO_USERS.get(required_approver, {}).get("rank", 99)
    if actor_rank < req_rank:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{actor}' lacks authority. Requires '{required_approver}' or higher.",
        )


def _run_workflow_sync(req: WorkflowRequest) -> None:
    try:
        for _ in stream_workflow(workflow_graph, req, on_event=_persist_and_broadcast):
            pass
    except Exception as exc:
        _persist_and_broadcast({
            "thread_id": req.request_id,
            "node": "system",
            "event": "workflow_error",
            "status": "FAILED",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "detail": {"error": str(exc)},
        })


def _resume_workflow_sync(
    thread_id: str, approved: bool, actor: str, plan_hash: str, comment: str
) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    for ev in resume_workflow_stream(
        workflow_graph,
        thread_id=thread_id,
        approved=approved,
        actor=actor,
        plan_hash=plan_hash,
        comment=comment,
        on_event=_persist_and_broadcast,
    ):
        collected.append(ev)
    return collected


# --- Routes ---
@app.get("/health")
def health():
    return {"status": "ok", "demo_mode": DEMO_MODE}


@app.post("/requests", status_code=202)
async def submit_request(
    body: SubmitRequestBody,
    x_demo_role: Optional[str] = Header(default=None, alias="X-Demo-Role"),
):
    actor = _resolve_actor(x_demo_role, body.requester_role)
    req_id = body.request_id or f"REQ-{uuid.uuid4().hex[:8].upper()}"

    req = WorkflowRequest(
        request_id=req_id,
        requester_role=actor,
        department=body.department,
        event_title=body.event_title,
        raw_text=body.raw_text,
        venue_id=body.venue_id,
        event_date=body.event_date,
        time_slot=body.time_slot,
        headcount=body.headcount,
        budget_amount=body.budget_amount,
    )
    active_threads.add(req_id)

    asyncio.create_task(asyncio.to_thread(_run_workflow_sync, req))
    return {"request_id": req_id, "thread_id": req_id, "status": "STARTED"}


async def _handle_hitl_decision(
    request_id: str,
    approved: bool,
    plan_hash: str,
    comment: str,
    actor: str,
) -> dict[str, Any]:
    pending = get_workflow_interrupt(workflow_graph, request_id)
    if not pending:
        raise HTTPException(
            status_code=404,
            detail=f"No pending HITL approval found for workflow '{request_id}'.",
        )

    _enforce_approver_authority(actor, pending.get("required_approver"))

    if pending.get("plan_hash") != plan_hash:
        raise HTTPException(
            status_code=409,
            detail="plan_hash mismatch: workflow plan was mutated after hash generation.",
        )

    events = await asyncio.to_thread(
        _resume_workflow_sync, request_id, approved, actor, plan_hash, comment
    )
    final_status = events[-1]["status"] if events else ("COMPLETED" if approved else "ROLLED_BACK")
    return {
        "request_id": request_id,
        "thread_id": request_id,
        "actor": actor,
        "approved": approved,
        "final_status": final_status,
    }


@app.post("/requests/{request_id}/approve")
async def approve_request(
    request_id: str,
    body: HitlDecisionBody,
    x_demo_role: Optional[str] = Header(default=None, alias="X-Demo-Role"),
):
    actor = _resolve_actor(x_demo_role, body.actor)
    return await _handle_hitl_decision(request_id, True, body.plan_hash, body.comment, actor)


@app.post("/requests/{request_id}/reject")
async def reject_request(
    request_id: str,
    body: HitlDecisionBody,
    x_demo_role: Optional[str] = Header(default=None, alias="X-Demo-Role"),
):
    actor = _resolve_actor(x_demo_role, body.actor)
    return await _handle_hitl_decision(request_id, False, body.plan_hash, body.comment, actor)


@app.post("/hitl/{request_id}/decision")
async def hitl_decision(
    request_id: str,
    body: HitlDecisionBody,
    x_demo_role: Optional[str] = Header(default=None, alias="X-Demo-Role"),
):
    if body.approved is None:
        raise HTTPException(status_code=422, detail="'approved' boolean is required.")
    actor = _resolve_actor(x_demo_role, body.actor)
    return await _handle_hitl_decision(request_id, body.approved, body.plan_hash, body.comment, actor)


@app.get("/events")
async def sse_events(replay: bool = Query(default=True)):
    """Server-Sent Events stream with 15s heartbeat ping and optional history replay."""
    queue: asyncio.Queue = asyncio.Queue()
    sse_subscribers.add(queue)

    async def event_generator():
        try:
            if replay:
                for past_ev in list(event_history):
                    yield {"event": "workflow_event", "data": json.dumps(past_ev, default=str)}
            while True:
                ev = await queue.get()
                yield {"event": "workflow_event", "data": json.dumps(ev, default=str)}
        finally:
            sse_subscribers.discard(queue)

    return EventSourceResponse(
        event_generator(),
        ping=15,
        headers={"X-Accel-Buffering": "no"},
    )


@app.get("/state")
def get_live_state():
    """Returns live Postgres venues, bookings, budgets, pending HITL queue, and audit logs."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM venues ORDER BY venue_id;")
            venues = [dict(r) for r in cur.fetchall()]

            cur.execute("SELECT * FROM venue_bookings ORDER BY created_at DESC LIMIT 50;")
            bookings = [dict(r) for r in cur.fetchall()]

            cur.execute("SELECT * FROM department_budgets ORDER BY department;")
            budgets = [dict(r) for r in cur.fetchall()]

            cur.execute("SELECT * FROM audit_logs ORDER BY event_id DESC LIMIT 100;")
            audit_logs = [dict(r) for r in cur.fetchall()]

            cur.execute("SELECT DISTINCT request_id FROM venue_bookings WHERE status = 'SOFT_HOLD';")
            db_hold_ids = {r["request_id"] for r in cur.fetchall()}

    pending_hitl = []
    pending_errors = []
    for tid in list(active_threads | db_hold_ids):
        try:
            intr = get_workflow_interrupt(workflow_graph, tid)
            if intr:
                pending_hitl.append(intr)
        except Exception as exc:
            logging.getLogger("uvicorn.error").exception("HITL lookup failed for %s", tid)
            pending_errors.append({"thread_id": tid, "error": str(exc)})

    return {
        "venues": venues,
        "bookings": bookings,
        "budgets": budgets,
        "pending_hitl": pending_hitl,
        "pending_errors": pending_errors,
        "audit_logs": audit_logs,
    }


@app.post("/demo/reset")
def reset_demo_state():
    """Clears bookings/audit logs and restores initial department budgets for clean live demos."""
    if not DEMO_MODE:
        raise HTTPException(status_code=403, detail="Reset is disabled when DEMO_MODE=false.")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("TRUNCATE TABLE venue_bookings, budget_holds, audit_logs RESTART IDENTITY;")
            cur.execute("""
                UPDATE department_budgets
                SET available_budget = total_budget, frozen_budget = 0;
            """)
    active_threads.clear()
    event_history.clear()
    return {"status": "reset_complete"}