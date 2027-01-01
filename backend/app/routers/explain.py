"""``POST /api/explain`` (Dev B).

Recomputes the solve from the same reviewed snapshot, builds the approved claim
catalog, optionally lets a model select and order those claims, validates the
selection, and returns either validated wording or the complete deterministic
template. The verdict itself always comes from the solver, never from this route.

Seam with Dev A: ``solve(payload)`` is the pure solver. It is imported lazily and
through a FastAPI dependency so this router stays importable, testable and
independent until ``app/solver.py`` and ``app/models.py`` land at CP1. When they
do, the only change here is the payload annotation (``SolveRequest``) and that
import.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, HTTPException
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from app.schemas.explanation import ExplainClaim, ExplainResponse
from app.services.explain_service import explain_snapshot
from app.services.narrator import build_narrator

router = APIRouter(prefix="/api", tags=["explanation"])

SolveFn = Callable[[Any], Any]

_UNAVAILABLE = (
    "Explanation needs the deterministic solver, which is not available yet. "
    "The verdict route is unaffected."
)

_DEGRADED = ExplainClaim(
    text=(
        "Explanation unavailable for this snapshot. The verdict above is "
        "unchanged and still comes from the solver."
    ),
    evidenceIds=[],
)


def get_solver() -> SolveFn:
    """Dev A's pure ``solve(snapshot) -> result`` function."""
    try:
        from app.solver import solve  # type: ignore[import-not-found]
    except ImportError as error:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from error
    return solve


def get_narrator():
    """Optional model selection; defaults to none (template only)."""
    return build_narrator()


@router.post(
    "/explain",
    response_model=ExplainResponse,
    summary="Grounded explanation for a solved snapshot",
    responses={
        503: {"description": "The solver is not wired yet"},
    },
)
def explain(
    solver: Annotated[SolveFn, Depends(get_solver)],
    narrator: Annotated[Any, Depends(get_narrator)],
    payload: Annotated[dict[str, Any], Body(description="The reviewed solve snapshot")],
) -> ExplainResponse:
    try:
        result = solver(payload)
    except ValidationError as error:
        # Malformed input keeps FastAPI's standard 422 shape.
        raise RequestValidationError(error.errors()) from error

    result_map = (
        result.model_dump() if hasattr(result, "model_dump") else dict(result)
    )
    try:
        explanation = explain_snapshot(payload, result_map, narrator)
    except Exception:  # noqa: BLE001 - solving must outlive explanation failures
        return ExplainResponse(mode="template", claims=[_DEGRADED])

    return ExplainResponse(
        mode=explanation.mode,
        claims=[
            ExplainClaim(text=claim.text, evidenceIds=list(claim.evidence_ids))
            for claim in explanation.claims
        ],
    )
