import logging
from typing import Annotated

from fastapi import APIRouter, Body, Depends

from app.dependencies import get_explanation_adapter
from app.explanation.claim_catalog import build_claim_catalog
from app.explanation.llm_adapter import ExplanationAdapter
from app.explanation.templates import render_template_explanation
from app.explanation.validator import validate_claims
from app.schemas.explanation import ExplainRequest, ExplanationResponse
from app.solver import solve

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["explanation"])


@router.post(
    "/explain",
    response_model=ExplanationResponse,
    responses={
        422: {"description": "Malformed snapshot"},
    },
)
async def explain(
    snapshot: Annotated[ExplainRequest, Body(...)],
    adapter: Annotated[ExplanationAdapter | None, Depends(get_explanation_adapter)],
) -> ExplanationResponse:
    result = solve(snapshot)
    catalog = build_claim_catalog(snapshot, result)
    if adapter is not None:
        try:
            candidates = await adapter.propose(snapshot, result, catalog)
            validated = validate_claims(candidates, catalog, result)
            return ExplanationResponse(mode="validated", claims=validated)
        except Exception as exc:
            logger.warning("Explanation model fallback: %s", exc)
    return render_template_explanation(snapshot, result)
