import json
import os
import time
from typing import Optional, Type, TypeVar

from dotenv import load_dotenv
from groq import APIError, Groq
from pydantic import BaseModel, ValidationError

from core.schemas import NegotiationProposal, ProposedDAG, WorkflowRequest

load_dotenv()

T = TypeVar("T", bound=BaseModel)

# Models supporting native json_schema vs json_object fallback
GROQ_SCHEMA_MODELS = [
    m.strip()
    for m in os.getenv(
        "GROQ_MODEL_CHAIN",
        "openai/gpt-oss-120b,openai/gpt-oss-20b",
    ).split(",")
    if m.strip()
]
GROQ_JSON_FALLBACK = "llama-3.3-70b-versatile"
FALLBACK_CODES = {400, 404, 429, 500, 503, 504}


def _get_client() -> Groq:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not set in environment.")
    return Groq(api_key=api_key)


def _generate_structured(prompt: str, schema: Type[T], temperature: float) -> T:
    client = _get_client()
    json_schema = schema.model_json_schema()
    last_err: Optional[Exception] = None

    for attempt in range(2):
        # 1. Try native Structured Outputs (json_schema, best-effort mode for Pydantic optional fields)
        for model_id in GROQ_SCHEMA_MODELS:
            try:
                resp = client.chat.completions.create(
                    model=model_id,
                    messages=[
                        {"role": "system", "content": "Respond strictly in valid JSON matching the requested schema."},
                        {"role": "user", "content": prompt},
                    ],
                    temperature=temperature,
                    response_format={
                        "type": "json_schema",
                        "json_schema": {
                            "name": schema.__name__,
                            "strict": False,
                            "schema": json_schema,
                        },
                    },
                )
                content = resp.choices[0].message.content
                if not content:
                    raise RuntimeError(f"{model_id} returned empty content")
                return schema.model_validate_json(content)
            except (APIError, ValidationError, RuntimeError) as exc:
                last_err = exc
                code = getattr(exc, "status_code", None)
                if code is None or code in FALLBACK_CODES:
                    print(f"  [groq fallback] {model_id} failed ({code or type(exc).__name__}), trying next...", flush=True)
                    continue
                raise

        # 2. Fallback to llama-3.3-70b-versatile with json_object mode + explicit schema in prompt
        try:
            resp = client.chat.completions.create(
                model=GROQ_JSON_FALLBACK,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Return ONLY a single valid JSON object matching this JSON Schema:\n"
                            f"{json.dumps(json_schema)}"
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                temperature=temperature,
                response_format={"type": "json_object"},
            )
            content = resp.choices[0].message.content
            if not content:
                raise RuntimeError(f"{GROQ_JSON_FALLBACK} returned empty content")
            return schema.model_validate_json(content)
        except (APIError, ValidationError, RuntimeError) as exc:
            last_err = exc
            print(f"  [groq fallback] {GROQ_JSON_FALLBACK} failed ({type(exc).__name__})", flush=True)

        if attempt == 0:
            time.sleep(2.0)

    raise RuntimeError(f"All Groq models failed. Last error: {last_err}")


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