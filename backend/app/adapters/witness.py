from typing import Protocol

from app.schemas.extraction import WitnessExtraction


class WitnessAdapter(Protocol):
    async def parse(self, text: str) -> WitnessExtraction:
        ...
