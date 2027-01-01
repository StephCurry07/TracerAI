from typing import Annotated

from fastapi import APIRouter, Body

from app.models import SolveRequest, SolveResponse
from app.solver import solve

router = APIRouter(prefix="/api", tags=["solver"])


@router.post(
    "/solve",
    response_model=SolveResponse,
    responses={
        422: {"description": "Malformed snapshot, unknown references or missing required observations"},
    },
)
def solve_snapshot(snapshot: Annotated[SolveRequest, Body(...)]) -> SolveResponse:
    return solve(snapshot)
