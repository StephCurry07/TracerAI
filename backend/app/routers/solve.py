"""``POST /api/solve`` (Dev A).

A thin transport over ``app.solver.solve``: request validation comes from
``app.models.SolveRequest``, the verdict from the pure function. No model call,
no network, no database, so the route behaves the same offline.

CP1 state: the route, its schema and its 422 behaviour exist; the solver itself
is the next commit. The import is resolved inside the handler so a malformed
body still answers 422 before the missing solver is reported, and so this module
never fails to import.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from app.models import SolveRequest, SolveResult

router = APIRouter(prefix="/api", tags=["solve"])

_PENDING = (
    "The deterministic solver is not implemented yet (checkpoint CP2). "
    "The schema and validation on this route are live."
)


def _load_solver():
    """Dev A's pure ``solve(snapshot) -> SolveResult``."""
    try:
        from app.solver import solve  # type: ignore[import-not-found]
    except ImportError as error:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED, detail=_PENDING
        ) from error
    return solve


@router.post(
    "/solve",
    response_model=SolveResult,
    summary="Deterministic feasibility, verdict and resolving offsets",
    response_description=(
        "Every enumerated scenario plus the decision derived from them"
    ),
    responses={
        422: {"description": "Malformed or unreviewed snapshot"},
        501: {"description": "CP1 stub; the solver lands at CP2"},
    },
)
def solve_snapshot(payload: SolveRequest) -> SolveResult:
    """Solve one reviewed snapshot.

    ``INCONSISTENT`` is a 200 answer: the snapshot is well formed but the
    evidence contradicts itself. Only malformed or unreviewed input is a 422.
    """
    return _load_solver()(payload)
