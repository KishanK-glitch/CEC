import os
from typing import Optional
from google import genai
from google.genai import types
from core.schemas import NegotiationProposal, ProposedDAG, WorkflowRequest

# Pin your exact verified Gemini Flash model ID in .env
DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


def _get_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in environment.")
    return genai.Client(api_key=api_key)


def propose_dag(
    req: WorkflowRequest, validation_error: Optional[str] = None
) -> ProposedDAG:
    client = _get_client()
    error_context = (
        f"\nYour previous DAG failed validation with: {validation_error}. Fix it."
        if validation_error
        else ""
    )

    prompt = (
        "You are an institutional workflow planner. Decompose the following request "
        "into a valid directed acyclic graph (DAG) using ONLY the allowed TaskType enum values.\n"
        "Never include cycles or duplicate tasks.\n"
        f"Request: {req.model_dump_json()}{error_context}"
    )

    response = client.models.generate_content(
        model=DEFAULT_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ProposedDAG,
            temperature=0.1,
        ),
    )
    return ProposedDAG.model_validate_json(response.text)


def propose_negotiation(
    req: WorkflowRequest,
    conflict_reason: str,
    available_alternatives: list[dict],
) -> NegotiationProposal:
    client = _get_client()

    prompt = (
        "You are an institutional conflict-negotiation agent. The current request hit a conflict.\n"
        f"Current Request: {req.model_dump_json()}\n"
        f"Conflict: {conflict_reason}\n"
        f"Available Alternatives from live DB: {available_alternatives}\n"
        "Propose the minimal valid adjustment (venue, date, time_slot, or budget) to resolve the conflict."
    )

    response = client.models.generate_content(
        model=DEFAULT_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=NegotiationProposal,
            temperature=0.2,
        ),
    )
    return NegotiationProposal.model_validate_json(response.text)