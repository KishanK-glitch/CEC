import concurrent.futures
import uuid
from decimal import Decimal

import pytest

from core.schemas import WorkflowRequest
from db.database import close_pool, get_conn, init_db, seed_db
from db.transactions import acquire_resource_hold, saga_rollback


TEST_DATE = "2099-05-20"
TEST_SLOT = "10:00-13:00"
TEST_VENUE = "MAIN_AUDITORIUM"
TEST_DEPT = "CSE"
TEST_BUDGET = 20000.0


@pytest.fixture(scope="module", autouse=True)
def setup_and_teardown_db():
    init_db()
    seed_db()
    # Clean any leftover test rows from prior runs
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM venue_bookings WHERE event_date = %s::date;", (TEST_DATE,))
            cur.execute("DELETE FROM budget_holds WHERE request_id LIKE 'STRESS-%';")
            cur.execute("DELETE FROM audit_logs WHERE request_id LIKE 'STRESS-%';")
    yield
    # Cleanup after tests finish so Neon stays clean for the live demo
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM venue_bookings WHERE event_date = %s::date;", (TEST_DATE,))
            cur.execute("DELETE FROM budget_holds WHERE request_id LIKE 'STRESS-%';")
            cur.execute("DELETE FROM audit_logs WHERE request_id LIKE 'STRESS-%';")
    close_pool()


def _get_dept_budget(dept: str) -> tuple[Decimal, Decimal]:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT available_budget, frozen_budget FROM department_budgets WHERE department = %s;",
                (dept,),
            )
            row = cur.fetchone()
            return row["available_budget"], row["frozen_budget"]


def test_concurrent_double_booking_and_saga_rollback():
    avail_before, frozen_before = _get_dept_budget(TEST_DEPT)

    def attempt_booking(idx: int) -> dict:
        req = WorkflowRequest(
            request_id=f"STRESS-{idx}-{uuid.uuid4().hex[:6]}",
            requester_role="Student",
            department=TEST_DEPT,
            event_title=f"Concurrent Stress Event {idx}",
            raw_text="Concurrency TOCTOU test",
            venue_id=TEST_VENUE,
            event_date=TEST_DATE,
            time_slot=TEST_SLOT,
            headcount=300,
            budget_amount=TEST_BUDGET,
        )
        return acquire_resource_hold(req)

    # 1. Fire 20 simultaneous booking attempts against Neon Postgres
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
        results = list(executor.map(attempt_booking, range(20)))

    successes = [r for r in results if r.get("ok") is True]
    conflicts = [r for r in results if r.get("ok") is False]

    # Strict TOCTOU invariant: exactly 1 winner, 19 clean conflicts
    assert len(successes) == 1, f"Expected 1 winner, got {len(successes)}"
    assert len(conflicts) == 19, f"Expected 19 conflicts, got {len(conflicts)}"

    winning_hold_id = successes[0]["soft_hold_id"]

    # Verify DB holds exactly 1 active SOFT_HOLD for that slot
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM venue_bookings
                WHERE venue_id = %s AND event_date = %s::date AND time_slot = %s
                  AND status IN ('SOFT_HOLD', 'CONFIRMED');
                """,
                (TEST_VENUE, TEST_DATE, TEST_SLOT),
            )
            assert cur.fetchone()["cnt"] == 1

    # Verify atomic budget freeze happened exactly once
    avail_during, frozen_during = _get_dept_budget(TEST_DEPT)
    assert avail_during == avail_before - Decimal(str(TEST_BUDGET))
    assert frozen_during == frozen_before + Decimal(str(TEST_BUDGET))

    # 2. Execute Saga compensating rollback
    saga_rollback(winning_hold_id, reason="Pytest HITL rejection simulation")

    # Verify budget is 100% restored and slot is free again
    avail_after, frozen_after = _get_dept_budget(TEST_DEPT)
    assert avail_after == avail_before
    assert frozen_after == frozen_before

    # Verify a fresh request can now acquire the released slot
    retry_res = attempt_booking(99)
    assert retry_res["ok"] is True
    saga_rollback(retry_res["soft_hold_id"], reason="Cleanup after retry verification")