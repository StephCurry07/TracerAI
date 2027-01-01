from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ObservationRole = Literal["desk", "dock", "flashA", "flashB"]


class ManifestEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    role: ObservationRole


class Observation(BaseModel):
    id: str
    role: ObservationRole
    time: str | None = None
    marking: str | None = None
    destination: str | None = None
    needsReview: bool = False


class WitnessExtraction(BaseModel):
    id: str
    text: str
    marking: str | None = None
    destination: str | None = None


class ExtractionResponse(BaseModel):
    observations: list[Observation]
    witness: WitnessExtraction | None
    mode: Literal["live", "cached"]
