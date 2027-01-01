from dataclasses import dataclass
from typing import Protocol

from app.schemas.extraction import ExtractionResponse


@dataclass(frozen=True)
class CacheKey:
    content_digest: str
    role: str
    extraction_version: str


class ExtractionCache(Protocol):
    def get(self, key: CacheKey) -> ExtractionResponse | None:
        ...

    def put(self, key: CacheKey, value: ExtractionResponse) -> None:
        ...
