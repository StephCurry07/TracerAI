from dataclasses import dataclass
from typing import Protocol, Sequence

from app.schemas.extraction import ExtractionResponse, ManifestEntry


@dataclass(frozen=True)
class SourceFrame:
    entry: ManifestEntry
    filename: str
    content: bytes


class VisionAdapter(Protocol):
    async def extract(
        self,
        frames: Sequence[SourceFrame],
        witness_text: str | None,
    ) -> ExtractionResponse:
        ...
