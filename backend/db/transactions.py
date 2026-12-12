import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from core.schemas import WorkflowRequest
from db.database import get_conn


def log_audit_event(
    request_id: str,
    node_name: str,
    status: str,
    message: str,
    metadata: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    meta_json = json.dumps(metadata or {}, default=str)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO audit_logs (request_id, node_name, status, message, metadata)
                VALUES (%s, %s, %s, %s, %s::jsonb)
                RETURNING event_id, request_id, node_name, status, message, metadata, created_at;
            """, (request_id, node_name, status, message, meta_json))
            return dict(cur.fetchone())


def _find_alternative_venues(cur, event_date: str, time_slot: str, headcount: int) -> list[dict[str, Any]]:
    cur.execute("""
        SELECT v.venue_id, v.name, v.capacity
        FROM venues v
        WHERE v.capacity >= %s
          AND NOT EXISTS (
              SELECT 1 FROM venue_bookings b
              WHERE b.venue_id = v.venue_id
                AND b.event_date = %s::date
                AND b.time_slot = %s
                AND b.status IN ('SOFT_HOLD', 'CONFIRMED')
                AND (b.status = 'CONFIRMED' OR b.expires_at > NOW())
          )
        ORDER BY v.capacity ASC;
    """, (headcount, event_date, time_slot))
    return [dict(r) for r in cur.fetchall()]


def acquire_resource_hold(req: WorkflowRequest, ttl_minutes: int = 15) -> dict[str, Any]:
    """
    Exact callback for graph.py `resource_hold_fn`.
    Atomically acquires BOTH a venue SOFT_HOLD (via partial UNIQUE index) AND a budget freeze
    inside a single PostgreSQL transaction. Zero TOCTOU race conditions.
    """
    hold_id = f"HOLD-{uuid.uuid4().hex[:10].upper()}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=ttl_minutes)

    with get_conn() as conn:
        with conn.cursor() as cur:
            # 1. Purge expired soft holds for this slot
            # 1. Purge expired soft holds for this slot AND release their frozen budgets atomically
            cur.execute("""
                UPDATE venue_bookings
                SET status = 'EXPIRED'
                WHERE venue_id = %s
                  AND event_date = %s::date
                  AND time_slot = %s
                  AND status = 'SOFT_HOLD'
                  AND expires_at <= NOW()
                RETURNING hold_id;
            """, (req.venue_id, req.event_date, req.time_slot))
            expired_holds = [r["hold_id"] for r in cur.fetchall()]

            for exp_hold_id in expired_holds:
                cur.execute("""
                    UPDATE budget_holds
                    SET status = 'RELEASED'
                    WHERE hold_id = %s AND status = 'FROZEN'
                    RETURNING department, amount;
                """, (exp_hold_id,))
                exp_budget = cur.fetchone()
                if exp_budget:
                    cur.execute("""
                        UPDATE department_budgets
                        SET available_budget = available_budget + %s,
                            frozen_budget = GREATEST(0, frozen_budget - %s)
                        WHERE department = %s;
                    """, (exp_budget["amount"], exp_budget["amount"], exp_budget["department"]))
            # 2. Atomic venue lock via partial UNIQUE index
            cur.execute("""
                INSERT INTO venue_bookings (hold_id, request_id, venue_id, event_date, time_slot, status, expires_at)
                VALUES (%s, %s, %s, %s::date, %s, 'SOFT_HOLD', %s)
                ON CONFLICT DO NOTHING
                RETURNING hold_id;
            """, (hold_id, req.request_id, req.venue_id, req.event_date, req.time_slot, expires_at))
            if not cur.fetchone():
                alts = _find_alternative_venues(cur, req.event_date, req.time_slot, req.headcount)
                return {
                    "ok": False,
                    "conflict": f"Venue {req.venue_id} is already held or booked on {req.event_date} ({req.time_slot}).",
                    "alternatives": alts,
                }

            # 3. Atomic budget freeze inside the exact same transaction
            if req.budget_amount > 0:
                cur.execute("""
                    UPDATE department_budgets
                    SET available_budget = available_budget - %s,
                        frozen_budget = frozen_budget + %s
                    WHERE department = %s
                      AND available_budget >= %s
                    RETURNING available_budget;
                """, (req.budget_amount, req.budget_amount, req.department, req.budget_amount))

                if not cur.fetchone():
                    # Roll back the venue soft-hold we just inserted so nothing leaks
                    cur.execute("UPDATE venue_bookings SET status = 'ROLLED_BACK' WHERE hold_id = %s;", (hold_id,))
                    return {
                        "ok": False,
                        "conflict": f"Insufficient available budget in {req.department} for ₹{req.budget_amount:,.2f}.",
                        "alternatives": [],
                    }

                cur.execute("""
                    INSERT INTO budget_holds (hold_id, request_id, department, amount, status)
                    VALUES (%s, %s, %s, %s, 'FROZEN');
                """, (hold_id, req.request_id, req.department, req.budget_amount))

            return {"ok": True, "soft_hold_id": hold_id, "alternatives": []}


def saga_commit(hold_id: str) -> None:
    """Exact callback for graph.py `saga_commit_fn(hold_id)`."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                UPDATE venue_bookings
                SET status = 'CONFIRMED'
                WHERE hold_id = %s
                  AND status = 'SOFT_HOLD'
                  AND expires_at > NOW()
                RETURNING request_id;
            """, (hold_id,))
            v_row = cur.fetchone()
            if not v_row:
                raise ValueError(
                    f"Cannot commit hold '{hold_id}': reservation is missing, expired, or already finalized."
                )
            req_id = v_row["request_id"]

            cur.execute("""
                UPDATE budget_holds
                SET status = 'DEDUCTED'
                WHERE hold_id = %s AND status = 'FROZEN'
                RETURNING department, amount;
            """, (hold_id,))
            b_row = cur.fetchone()
            if b_row:
                cur.execute("""
                    UPDATE department_budgets
                    SET frozen_budget = GREATEST(0, frozen_budget - %s)
                    WHERE department = %s;
                """, (b_row["amount"], b_row["department"]))


def saga_rollback(hold_id: str, reason: str = "Workflow rejected or renegotiated") -> None:
    """Exact callback for graph.py `saga_rollback_fn(hold_id)`."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                UPDATE venue_bookings
                SET status = 'ROLLED_BACK'
                WHERE hold_id = %s AND status IN ('SOFT_HOLD', 'CONFIRMED')
                RETURNING request_id;
            """, (hold_id,))
            v_row = cur.fetchone()
            req_id = v_row["request_id"] if v_row else hold_id

            cur.execute("""
                UPDATE budget_holds
                SET status = 'ROLLED_BACK'
                WHERE hold_id = %s AND status = 'FROZEN'
                RETURNING department, amount;
            """, (hold_id,))
            b_row = cur.fetchone()
            if b_row:
                cur.execute("""
                    UPDATE department_budgets
                    SET available_budget = available_budget + %s,
                        frozen_budget = frozen_budget - %s
                    WHERE department = %s;
                """, (b_row["amount"], b_row["amount"], b_row["department"]))

            cur.execute("""
                INSERT INTO audit_logs (request_id, node_name, status, message, metadata)
                VALUES (%s, 'SAGA_ENGINE', 'ROLLED_BACK', %s, %s::jsonb);
            """, (req_id, f"Saga compensating rollback executed for {hold_id}", json.dumps({"hold_id": hold_id, "reason": reason})))