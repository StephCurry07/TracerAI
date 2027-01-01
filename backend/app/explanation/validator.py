from typing import Any

from app.schemas.explanation import Claim


def validate_claims(
    candidate_claims: list[Claim],
    allowed_claims: list[Any],
    result: Any,
) -> list[Claim]:
    raise NotImplementedError
