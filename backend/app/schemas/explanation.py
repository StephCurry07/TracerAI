from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Claim(BaseModel):
    text: str
    evidenceIds: list[str]


class ExplanationResponse(BaseModel):
    mode: Literal["validated", "template"]
    claims: list[Claim]


class Departure(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    time: str
    marking: str
    item: str


class Arrival(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    time: str
    destination: str
    marking: None = None


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination: str
    requiredItem: str


class Travel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    min: int = Field(ge=0)
    max: int = Field(ge=0)


class Clock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    offsets: list[int]


class Calibration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    offsets: list[int]
    timeA: str | None = None
    timeB: str | None = None


class Witness(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    text: str
    marking: str | None = None
    destination: str | None = None


class ExplainRequest(BaseModel):
    """Reviewed snapshot mirror; swap to shared app.models.SolveRequest at CP1 contract lock."""

    model_config = ConfigDict(extra="forbid")

    departures: list[Departure]
    arrivals: list[Arrival]
    target: Target
    travel: Travel
    clock: Clock
    calibration: Calibration | None = None
    witness: Witness | None = None
