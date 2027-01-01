from typing import Literal

from pydantic import BaseModel

from app.models import SolveRequest


class Claim(BaseModel):
    text: str
    evidenceIds: list[str]


class ExplanationResponse(BaseModel):
    mode: Literal["validated", "template"]
    claims: list[Claim]


class ExplainRequest(SolveRequest):
    """Reviewed snapshot shared with /api/solve."""
