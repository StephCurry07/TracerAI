from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class AllowedClaim:
    id: str
    text: str
    evidence_ids: tuple[str, ...]


def build_claim_catalog(snapshot: Any, result: Any) -> list[AllowedClaim]:
    raise NotImplementedError
