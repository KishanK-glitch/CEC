import os
from contextlib import contextmanager
from typing import Iterator
from dotenv import load_dotenv
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set in environment or .env")

pool = ConnectionPool(
    conninfo=DATABASE_URL,
    min_size=1,
    max_size=10,
    max_idle=120,
    max_lifetime=300,
    check=getattr(ConnectionPool, "check_connection", None),
    kwargs={
        "autocommit": False,
        "prepare_threshold": 0,  # Required for Neon/Supabase PgBouncer poolers
        "row_factory": dict_row,
        "keepalives": 1,
        "keepalives_idle": 30,
        "keepalives_interval": 10,
        "keepalives_count": 5,
    },
    open=False,
)


def open_pool() -> None:
    if pool.closed:
        pool.open(wait=True)


def close_pool() -> None:
    if not pool.closed:
        pool.close()


@contextmanager
def get_conn() -> Iterator:
    open_pool()
    with pool.connection() as conn:
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def init_db() -> None:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS vector;")

            cur.execute("""
                CREATE TABLE IF NOT EXISTS venues (
                    venue_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    capacity INT NOT NULL CHECK (capacity > 0),
                    department TEXT NOT NULL
                );
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS venue_bookings (
                    hold_id TEXT PRIMARY KEY,
                    request_id TEXT NOT NULL,
                    venue_id TEXT NOT NULL REFERENCES venues(venue_id),
                    event_date DATE NOT NULL,
                    time_slot TEXT NOT NULL,
                    status TEXT NOT NULL CHECK (status IN ('SOFT_HOLD', 'CONFIRMED', 'ROLLED_BACK', 'EXPIRED')),
                    expires_at TIMESTAMPTZ NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
            """)
            cur.execute("""
                CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_venue_slot
                ON venue_bookings (venue_id, event_date, time_slot)
                WHERE status IN ('SOFT_HOLD', 'CONFIRMED');
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS department_budgets (
                    department TEXT PRIMARY KEY,
                    total_budget NUMERIC(12, 2) NOT NULL,
                    available_budget NUMERIC(12, 2) NOT NULL CHECK (available_budget >= 0),
                    frozen_budget NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (frozen_budget >= 0)
                );
            """)

            # Keyed by hold_id so saga_commit(hold_id) & saga_rollback(hold_id) work seamlessly
            cur.execute("""
                CREATE TABLE IF NOT EXISTS budget_holds (
                    hold_id TEXT PRIMARY KEY,
                    request_id TEXT NOT NULL,
                    department TEXT NOT NULL REFERENCES department_budgets(department),
                    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
                    status TEXT NOT NULL CHECK (status IN ('FROZEN', 'DEDUCTED', 'ROLLED_BACK')),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS academic_blackouts (
                    blackout_date DATE PRIMARY KEY,
                    reason TEXT NOT NULL
                );
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS bylaws (
                    rule_id TEXT PRIMARY KEY,
                    version TEXT NOT NULL,
                    tier INT NOT NULL CHECK (tier IN (1, 2)),
                    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'DEPRECATED')),
                    category TEXT NOT NULL,
                    text TEXT NOT NULL,
                    conflict_group TEXT,
                    embedding vector(768)
                );
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS audit_logs (
                    event_id SERIAL PRIMARY KEY,
                    request_id TEXT NOT NULL,
                    node_name TEXT NOT NULL,
                    status TEXT NOT NULL,
                    message TEXT NOT NULL,
                    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
            """)


def seed_db() -> None:
    with get_conn() as conn:
        with conn.cursor() as cur:
            venues = [
                ("MAIN_AUDITORIUM", "Main Auditorium", 500, "CENTRAL"),
                ("SEM_HALL_A", "Seminar Hall A", 150, "CSE"),
                ("SEM_HALL_B", "Seminar Hall B", 150, "ECE"),
                ("CONF_ROOM_1", "Executive Conference Room", 40, "ADMIN"),
            ]
            for v in venues:
                cur.execute("""
                    INSERT INTO venues (venue_id, name, capacity, department)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (venue_id) DO NOTHING;
                """, v)

            budgets = [
                ("CSE", 100000.00, 100000.00, 0.00),
                ("ECE", 75000.00, 75000.00, 0.00),
                ("CULTURAL", 40000.00, 40000.00, 0.00),
            ]
            for b in budgets:
                cur.execute("""
                    INSERT INTO department_budgets (department, total_budget, available_budget, frozen_budget)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (department) DO NOTHING;
                """, b)

            blackouts = [
                ("2026-12-15", "End-Semester Theory Examinations (Block A)"),
                ("2026-12-16", "End-Semester Theory Examinations (Block B)"),
                ("2026-12-17", "End-Semester Theory Examinations (Block C)"),
            ]
            for dt, reason in blackouts:
                cur.execute("""
                    INSERT INTO academic_blackouts (blackout_date, reason)
                    VALUES (%s, %s)
                    ON CONFLICT (blackout_date) DO NOTHING;
                """, (dt, reason))