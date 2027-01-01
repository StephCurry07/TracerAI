from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.time_utils import is_valid_time, parse_time


def _validate_time(value: str) -> str:
    if not is_valid_time(value):
        raise ValueError("Time must use HH:MM:SS (00:00:00-23:59:59)")
    return value


def _validate_sorted_unique_offsets(offsets: list[int]) -> list[int]:
    if not offsets:
        raise ValueError("At least one offset is required")
    if any(left >= right for left, right in zip(offsets, offsets[1:])):
        raise ValueError("Offsets must be sorted unique integers")
    return offsets


class Departure(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    time: str
    marking: str = Field(min_length=1)
    item: str = Field(min_length=1)

    @field_validator("time")
    @classmethod
    def _check_time(cls, value: str) -> str:
        return _validate_time(value)


class Arrival(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    time: str
    destination: str = Field(min_length=1)
    marking: None = None

    @field_validator("time")
    @classmethod
    def _check_time(cls, value: str) -> str:
        return _validate_time(value)


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination: str = Field(min_length=1)
    requiredItem: str = Field(min_length=1)


class Travel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    min: int = Field(ge=0)
    max: int = Field(ge=0)

    @model_validator(mode="after")
    def _check_bounds(self) -> "Travel":
        if self.max < self.min:
            raise ValueError("Travel max must be greater than or equal to min")
        return self


class Clock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    offsets: list[int] = Field(min_length=1)

    @field_validator("offsets")
    @classmethod
    def _check_offsets(cls, value: list[int]) -> list[int]:
        return _validate_sorted_unique_offsets(value)


class Calibration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    offsets: list[int] = Field(min_length=1)
    timeA: str | None = None
    timeB: str | None = None

    @field_validator("offsets")
    @classmethod
    def _check_offsets(cls, value: list[int]) -> list[int]:
        return _validate_sorted_unique_offsets(value)

    @field_validator("timeA", "timeB")
    @classmethod
    def _check_optional_time(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_time(value)

    @model_validator(mode="after")
    def _check_exact_flash(self) -> "Calibration":
        if (self.timeA is None) != (self.timeB is None):
            raise ValueError("Calibration timeA and timeB must be provided together")
        if self.timeA is not None and self.timeB is not None:
            if len(self.offsets) != 1:
                raise ValueError("Exact flash calibration must have a single offset")
            difference = parse_time(self.timeB) - parse_time(self.timeA)
            if self.offsets[0] != difference:
                raise ValueError("Exact flash calibration offset must equal timeB minus timeA")
        return self


class Witness(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    text: str = Field(min_length=1)
    marking: str | None = Field(default=None, min_length=1)
    destination: str | None = Field(default=None, min_length=1)


class SolveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    departures: list[Departure]
    arrivals: list[Arrival]
    target: Target
    travel: Travel
    clock: Clock
    calibration: Calibration | None = None
    witness: Witness | None = None

    @model_validator(mode="after")
    def _check_snapshot(self) -> "SolveRequest":
        if len(self.departures) != 2:
            raise ValueError("Exactly two departure observations are required")
        if len(self.arrivals) != 2:
            raise ValueError("Exactly two arrival observations are required")

        ids = [departure.id for departure in self.departures]
        ids.extend(arrival.id for arrival in self.arrivals)
        ids.extend((self.travel.id, self.clock.id))
        if self.calibration is not None:
            ids.append(self.calibration.id)
        if self.witness is not None:
            ids.append(self.witness.id)
        seen: set[str] = set()
        for evidence_id in ids:
            if evidence_id in seen:
                raise ValueError(f"Repeated evidence ID: {evidence_id}")
            seen.add(evidence_id)

        items = [departure.item for departure in self.departures]
        if len(set(items)) != len(items):
            raise ValueError("Departure items must be unique inventory keys")

        destinations = [arrival.destination for arrival in self.arrivals]
        if len(set(destinations)) != len(destinations):
            raise ValueError("Arrival destinations must be distinct")

        if self.target.destination not in destinations:
            raise ValueError(f"Unknown target destination: {self.target.destination}")
        if self.target.requiredItem not in items:
            raise ValueError(f"Unknown target required item: {self.target.requiredItem}")

        markings = {departure.marking for departure in self.departures}
        if self.witness is not None:
            if self.witness.marking is not None and self.witness.marking not in markings:
                raise ValueError("Witness marking must reference a departure marking or be null")
            if self.witness.destination is not None and self.witness.destination not in destinations:
                raise ValueError("Witness destination must reference an arrival destination or be null")

        departure_seconds = [parse_time(departure.time) for departure in self.departures]
        arrival_seconds = [parse_time(arrival.time) for arrival in self.arrivals]
        if max(arrival_seconds) < min(departure_seconds):
            raise ValueError("Midnight crossings are not supported; review the timestamps")
        return self


SolveStatus = Literal["VERIFIED", "MISROUTED", "INCONCLUSIVE", "INCONSISTENT"]


class Leg(BaseModel):
    departureId: str
    arrivalId: str
    seconds: int


class Scenario(BaseModel):
    offset: int
    legs: list[Leg]
    violations: list[str]
    witnessMatch: bool | None = None


class SolveResponse(BaseModel):
    status: SolveStatus
    feasibleCount: int
    assignmentCount: int
    possibleItems: list[str]
    resolvingOffsets: list[int]
    scenarios: list[Scenario]
