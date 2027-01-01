from typing import Any

from app.explanation.claim_catalog import build_claim_catalog
from app.schemas.explanation import Claim, ExplanationResponse


def render_template_explanation(snapshot: Any, result: Any) -> ExplanationResponse:
    catalog = build_claim_catalog(snapshot, result)
    return ExplanationResponse(
        mode="template",
        claims=[Claim(text=claim.text, evidenceIds=list(claim.evidence_ids)) for claim in catalog],
    )
