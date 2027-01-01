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
    #: Why a field is blank, in the operator's words: two readers disagreed, or
    #: the second one could not run. Never a value, only a reason.
    reviewNote: str | None = None


class WitnessExtraction(BaseModel):
    id: str
    text: str
    marking: str | None = None
    destination: str | None = None


class ExtractionResponse(BaseModel):
    observations: list[Observation]
    witness: WitnessExtraction | None
    mode: Literal["live", "cached"]
