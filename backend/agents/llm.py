import os
from typing import Optional, Type, TypeVar
from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel
from core.schemas import NegotiationProposal, ProposedDAG, WorkflowRequest

load_dotenv()

T = TypeVar("T", bound=BaseModel)

# Put your fastest verified model first, followed by backups from your ping test
MODEL_CHAIN = [
    m.strip()
    for m in os.getenv(
        "GEMINI_MODEL_CHAIN",
        "gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite",
    ).split(",")
    if m.strip()
]


def _get_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in environment.")
    return genai.Client(api_key=api_key)


def _generate_structured(prompt: str, schema: Type[T], temperature: float) -> T:
    client = _get_client()
    last_err: Optional[Exception] = None

    for model_id in MODEL_CHAIN:
        try:
            response = client.models.generate_content(
                model=model_id,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=schema,
                    temperature=temperature,
                ),
            )
            return schema.model_validate_json(response.text)
        except APIError as exc:
            last_err = exc
            if getattr(exc, "code", None) in (429, 503):
                continue
            raise

    raise RuntimeError(f"All Gemini models in chain failed. Last error: {last_err}")


def propose_dag(
    req: WorkflowRequest, validation_error: Optional[str] = None
) -> ProposedDAG:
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
    return _generate_structured(prompt, ProposedDAG, temperature=0.1)


def propose_negotiation(
    req: WorkflowRequest,
    conflict_reason: str,
    available_alternatives: list[dict],
) -> NegotiationProposal:
    prompt = (
        "You are an institutional conflict-negotiation agent. The current request hit a conflict.\n"
        f"Current Request: {req.model_dump_json()}\n"
        f"Conflict: {conflict_reason}\n"
        f"Available Alternatives from live DB: {available_alternatives}\n"
        "Propose the minimal valid adjustment (venue, date, time_slot, or budget) to resolve the conflict."
    )
    return _generate_structured(prompt, NegotiationProposal, temperature=0.2)