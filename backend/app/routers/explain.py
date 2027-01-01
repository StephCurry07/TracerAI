from typing import Annotated

from fastapi import APIRouter, Body, HTTPException

from app.schemas.explanation import ExplainRequest, ExplanationResponse

router = APIRouter(prefix="/api", tags=["explanation"])


@router.post(
    "/explain",
    response_model=ExplanationResponse,
    responses={
        422: {"description": "Malformed snapshot"},
        501: {"description": "Explanation pipeline not wired yet"},
        503: {"description": "Explanation unavailable; solving remains available"},
    },
)
def explain(snapshot: Annotated[ExplainRequest, Body(...)]) -> ExplanationResponse:
    raise HTTPException(status_code=501, detail="Explanation pipeline not implemented yet")
