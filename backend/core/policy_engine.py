import hashlib
import json
import math
import os
from collections import defaultdict
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from google import genai

from core.schemas import PolicyResult, WorkflowRequest
from db.database import get_conn

load_dotenv()

BYLAWS_PATH = Path(__file__).resolve().parent.parent / "data" / "bylaws.json"
EMBEDDING_DIM = 768
SIMILARITY_CONFIDENCE_THRESHOLD = 0.68

_genai_client: Optional[genai.Client] = None


def _get_genai_client() -> Optional[genai.Client]:
    global _genai_client
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    if _genai_client is None:
        _genai_client = genai.Client(api_key=api_key)
    return _genai_client


def _deterministic_fallback_embedding(text: str, dim: int = EMBEDDING_DIM) -> list[float]:
    """Deterministic unit-norm fallback vector if Gemini embedding API is rate-limited/offline."""
    vec = [0.0] * dim
    for token in text.lower().split():
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def embed_text(text: str) -> list[float]:
    """Generates a 768-dim embedding via Gemini API with safe deterministic fallback."""
    client = _get_genai_client()
    if client is not None:
        for model_name in ("text-embedding-004", "gemini-embedding-001"):
            try:
                resp = client.models.embed_content(model=model_name, contents=text)
                values = list(resp.embeddings[0].values)
                if len(values) >= EMBEDDING_DIM:
                    return values[:EMBEDDING_DIM]
            except Exception:
                continue
    return _deterministic_fallback_embedding(text)


def _to_pgvector_literal(vec: list[float]) -> str:
    return "[" + ",".join(f"{x:.6f}" for x in vec) + "]"


def sync_bylaws_to_db(force: bool = False) -> int:
    """Loads bylaws.json into Neon Postgres with pgvector embeddings (skips if already synced)."""
    bylaws = json.loads(BYLAWS_PATH.read_text(encoding="utf-8"))
    with get_conn() as conn:
        with conn.cursor() as cur:
            if not force:
                cur.execute("SELECT COUNT(*) AS cnt FROM bylaws WHERE embedding IS NOT NULL;")
                existing = cur.fetchone()["cnt"]
                if existing >= len(bylaws):
                    return existing
            for rule in bylaws:
                emb_literal = _to_pgvector_literal(embed_text(rule["text"]))
                cur.execute(
                    """
                    INSERT INTO bylaws (rule_id, version, tier, status, category, text, conflict_group, embedding)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector)
                    ON CONFLICT (rule_id) DO UPDATE SET
                        version = EXCLUDED.version,
                        tier = EXCLUDED.tier,
                        status = EXCLUDED.status,
                        category = EXCLUDED.category,
                        text = EXCLUDED.text,
                        conflict_group = EXCLUDED.conflict_group,
                        embedding = EXCLUDED.embedding;
                    """,
                    (
                        rule["rule_id"],
                        rule["version"],
                        rule["tier"],
                        rule["status"],
                        rule["category"],
                        rule["text"],
                        rule.get("conflict_group"),
                        emb_literal,
                    ),
                )
    return len(bylaws)


def _escalate_approver(
    current: Optional[str], minimum: str
) -> str:
    rank = {"HOD": 1, "Dean": 2, "Principal": 3}
    if current is None:
        return minimum
    return current if rank[current] >= rank[minimum] else minimum


def evaluate_policy(req: WorkflowRequest) -> PolicyResult:
    """
    Neuro-Symbolic Policy Gatekeeper (plugs into graph.py `policy_eval_fn`):
    1. Tier-1 Hard Invariants (100% deterministic Python + SQL; never LLM-overridable).
    2. Tier-2 Semantic Bylaw Retrieval via pgvector with strict `status = 'ACTIVE'` filtering.
    3. Fail-Closed Escalation on conflicting active clauses or low retrieval confidence.
    """
    violated_rules: list[str] = []
    cited_clauses: list[str] = []
    required_approver: Optional[str] = None
    fail_closed_reason: Optional[str] = None

    with get_conn() as conn:
        with conn.cursor() as cur:
            # --- TIER-1A: Venue Existence & Fire-Safety Capacity Invariant ---
            cur.execute(
                "SELECT name, capacity FROM venues WHERE venue_id = %s;",
                (req.venue_id,),
            )
            venue = cur.fetchone()
            if not venue:
                violated_rules.append(f"BYLAW-1.5: Unknown venue_id '{req.venue_id}'.")
            elif req.headcount > venue["capacity"]:
                violated_rules.append(
                    f"BYLAW-1.5: Requested headcount ({req.headcount}) exceeds "
                    f"{venue['name']} certified capacity ({venue['capacity']})."
                )
                cited_clauses.append("[BYLAW-1.5 v1.4 | ACTIVE | Tier-1] Headcount cannot exceed certified venue capacity.")

            # --- TIER-1B: Academic Exam Calendar Blackout Invariant ---
            cur.execute(
                "SELECT reason FROM academic_blackouts WHERE blackout_date = %s::date;",
                (req.event_date,),
            )
            blackout = cur.fetchone()
            if blackout:
                violated_rules.append(
                    f"BYLAW-1.6: {req.event_date} is an institutional exam blackout ({blackout['reason']})."
                )
                cited_clauses.append(f"[BYLAW-1.6 v3.1 | ACTIVE | Tier-1] Exam blackout: {blackout['reason']}.")

            # Hard Tier-1 violation -> BLOCK immediately (routes to Negotiator Agent)
            if violated_rules:
                return PolicyResult(
                    status="BLOCKED",
                    required_approver=None,
                    violated_rules=violated_rules,
                    cited_clauses=cited_clauses,
                    fail_closed_reason=None,
                )

            # --- TIER-1C: Deterministic Tiered Budget Approval Ladder ---
            if req.budget_amount > 50000:
                required_approver = "Principal"
                cited_clauses.append("[BYLAW-1.4 v2.0 | ACTIVE | Tier-1] Budget > ₹50,000 requires Principal sign-off.")
            elif req.budget_amount > 25000:
                required_approver = "Dean"
                cited_clauses.append("[BYLAW-1.3 v2.0 | ACTIVE | Tier-1] Budget ₹25,001–₹50,000 requires Dean sign-off.")
            elif req.budget_amount > 10000:
                required_approver = "HOD"
                cited_clauses.append("[BYLAW-1.2 v2.0 | ACTIVE | Tier-1] Budget ₹10,001–₹25,000 requires HOD sign-off.")
            else:
                cited_clauses.append("[BYLAW-1.1 v2.0 | ACTIVE | Tier-1] Budget <= ₹10,000 eligible for auto-approval.")

            # --- TIER-2: pgvector Semantic Retrieval (STRICT status='ACTIVE' filter) ---
            query_text = (
                f"{req.event_title}. {req.raw_text} "
                f"Department: {req.department}. Headcount: {req.headcount}. "
                f"Time slot: {req.time_slot}."
            )
            q_vec = _to_pgvector_literal(embed_text(query_text))

            cur.execute(
                """
                SELECT rule_id, version, text, conflict_group,
                       1 - (embedding <=> %s::vector) AS similarity
                FROM bylaws
                WHERE status = 'ACTIVE' AND tier = 2
                ORDER BY embedding <=> %s::vector
                LIMIT 3;
                """,
                (q_vec, q_vec),
            )
            tier2_hits = cur.fetchall()

    # Format retrieved Tier-2 citations & inspect for conflicts or low confidence
    conflict_buckets: dict[str, list[str]] = defaultdict(list)
    top_similarity = 0.0

    for hit in tier2_hits:
        sim = float(hit["similarity"]) if hit["similarity"] is not None else 0.0
        top_similarity = max(top_similarity, sim)
        cited_clauses.append(
            f"[{hit['rule_id']} {hit['version']} | ACTIVE | Tier-2 | sim={sim:.2f}] {hit['text']}"
        )
        if hit["conflict_group"] and sim >= SIMILARITY_CONFIDENCE_THRESHOLD:
            rule_id = hit["rule_id"]
            if rule_id in ("BYLAW-2.3", "BYLAW-2.4"):
                overnight_context = (
                    "overnight" in req.raw_text.lower()
                    or "24-hour" in req.raw_text.lower()
                    or "hackathon" in req.raw_text.lower()
                    or req.time_slot.endswith(("20:00", "21:00", "22:00", "23:00"))
                )
                relevant = (rule_id == "BYLAW-2.4" and overnight_context) or (
                    rule_id == "BYLAW-2.3" and not overnight_context
                )
                if relevant:
                    conflict_buckets[hit["conflict_group"]].append(rule_id)
            else:
                conflict_buckets[hit["conflict_group"]].append(rule_id)

    # Fail-Closed Check 1: Conflicting ACTIVE Tier-2 bylaws detected
    for group, rule_ids in conflict_buckets.items():
        if len(rule_ids) >= 2:
            required_approver = _escalate_approver(required_approver, "Dean")
            fail_closed_reason = (
                f"Conflicting ACTIVE Tier-2 bylaws retrieved in group '{group}' "
                f"({', '.join(rule_ids)}). Failing closed to {required_approver} authorization."
            )
            break

    # Fail-Closed Check 2: Low retrieval confidence on ambiguous non-trivial requests
    if (
        not fail_closed_reason
        and required_approver is not None
        and tier2_hits
        and top_similarity < SIMILARITY_CONFIDENCE_THRESHOLD
    ):
        required_approver = _escalate_approver(required_approver, "HOD")
        fail_closed_reason = (
            f"Low Tier-2 bylaw retrieval confidence (top similarity={top_similarity:.2f} < "
            f"{SIMILARITY_CONFIDENCE_THRESHOLD}). Failing closed to {required_approver} review."
        )

    final_status = "HITL_REQUIRED" if (required_approver or fail_closed_reason) else "APPROVED"
    return PolicyResult(
        status=final_status,
        required_approver=required_approver,
        violated_rules=[],
        cited_clauses=cited_clauses,
        fail_closed_reason=fail_closed_reason,
    )