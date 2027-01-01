import re
from typing import Any

from app.schemas.explanation import Claim

_NUMBER_RE = re.compile(r"(?<![A-Za-z0-9])-?\d+(?:\.\d+)?")


class ClaimValidationError(ValueError):
    pass


def _normalize(text: str) -> str:
    return " ".join(text.split())


def _numbers(text: str) -> list[str]:
    return _NUMBER_RE.findall(text)


def validate_claims(
    candidate_claims: list[Claim],
    allowed_claims: list[Any],
    result: Any,
) -> list[Claim]:
    if not candidate_claims:
        raise ClaimValidationError("Explanation must contain at least one supported claim")
    catalog = list(allowed_claims)
    if not catalog:
        raise ClaimValidationError("No approved claims are available")

    by_text: dict[str, Any] = {}
    for allowed in catalog:
        by_text[_normalize(allowed.text)] = allowed

    result_status = getattr(result, "status", None)
    selected: list[Claim] = []
    seen_texts: set[str] = set()
    for candidate in candidate_claims:
        if not isinstance(candidate, Claim):
            raise ClaimValidationError("Claim must be a Claim object")
        normalized = _normalize(candidate.text)
        allowed = by_text.get(normalized)
        if allowed is None:
            raise ClaimValidationError("Claim wording is not in the approved catalog")
        if _numbers(candidate.text) != _numbers(allowed.text):
            raise ClaimValidationError("Claim contains an unapproved numeric value")
        allowed_status = getattr(allowed, "status", None)
        if (
            getattr(allowed, "kind", None) == "decision"
            and allowed_status is not None
            and result_status is not None
            and allowed_status != result_status
        ):
            raise ClaimValidationError("Decision claim does not agree with the verdict")
        if normalized in seen_texts:
            raise ClaimValidationError("Duplicate claim in selection")
        seen_texts.add(normalized)
        if not candidate.evidenceIds:
            raise ClaimValidationError("Claim has no evidence citations")
        if len(set(candidate.evidenceIds)) != len(candidate.evidenceIds):
            raise ClaimValidationError("Claim citations must be unique")
        permitted = set(getattr(allowed, "evidence_ids", ()))
        for evidence_id in candidate.evidenceIds:
            if evidence_id not in permitted:
                raise ClaimValidationError(f"Evidence ID {evidence_id} is not permitted for this claim")
        selected.append(Claim(text=allowed.text, evidenceIds=list(candidate.evidenceIds)))

    selected_texts = {_normalize(claim.text) for claim in selected}
    for allowed in catalog:
        if getattr(allowed, "required", False) and _normalize(allowed.text) not in selected_texts:
            raise ClaimValidationError("Required decision claim is missing")
    return selected
