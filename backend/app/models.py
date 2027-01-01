"""Shared request and response models for the solver boundary (Dev A).

One reviewed snapshot goes in; one deterministic result comes out. The wire
names are the contract: ``feasibleCount``, ``departureId`` and friends are
spelled exactly as in ``fixtures/*.json`` and ``frontend/src/api/contracts.ts``,
so ``SolveResult.model_dump()`` *is* the response body and Dev B's explanation
layer can consume it without a translation step.

Validation lives here, not in the solver. ``/api/solve`` and ``/api/explain``
therefore reject the same malformed snapshot with the same 422 shape, and the
solver can assume everything it receives has already been reviewed:

* two departures and two arrivals, with globally unique evidence ids;
* a departure always carries its sticker marking and its inventory item;
* a dock marking is ``null`` — the plain backs are the contract, not an accident;
* ``HH:MM:SS`` on one day, arrivals after departures, no midnight crossing;
* ``0 <= travel.min <= travel.max``;
* a target that references a real arrival destination and a real item;
* a calibration whose exact flash agrees with its own offset.

A snapshot that is well formed but physically impossible is *not* rejected here:
it returns HTTP 200 with ``INCONSISTENT``, because contradictory evidence is a
finding the operator must see, not a client mistake.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

# --------------------------------------------------------------------- scalars

#: Same-day wall clock, ``HH:MM:SS``. The pattern bounds every field, so an
#: impossible value such as ``16:99:00`` is a 422 instead of a silent wrap.
#: Observations are whole seconds; sub-second precision is not in the contract.
TIME_PATTERN = r"^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$"

TimeOfDay = Annotated[str, StringConstraints(pattern=TIME_PATTERN)]
Label = Annotated[str, StringConstraints(min_length=1)]
EvidenceId = Annotated[str, StringConstraints(min_length=1)]

_HOUR = 3_600


def seconds_of_day(value: str) -> int:
    """``"16:02:10"`` -> ``57730``.

    Always subtract full times, never just the seconds field: the fixtures cross
    minute boundaries and one test crosses an hour boundary.
    """
    hours, minutes, seconds = value.split(":")
    return int(hours) * _HOUR + int(minutes) * 60 + int(seconds)


# -------------------------------------------------------------------- requests


class _Record(BaseModel):
    """Unknown keys are a contract drift, so they are rejected, not ignored."""

    model_config = ConfigDict(extra="forbid")


class Departure(_Record):
    """A case leaving the desk camera. ``time`` is on the reference clock A."""

    id: EvidenceId
    time: TimeOfDay
    #: Visible sticker, or ``None`` when the frame was unreadable. Solving needs
    #: a reviewed value; identity is never guessed from arrival order.
    marking: str | None
    #: Inventory key resolved from the sticker (``circle`` -> ``projector``).
    item: Label


class Arrival(_Record):
    """A case seen by the loading camera. ``time`` is on clock B, uncorrected."""

    id: EvidenceId
    time: TimeOfDay
    destination: Label
    #: Could not be anything but ``None``: both dock backs are plain. Keeping the
    #: key required makes "marking unknown" explicit rather than omitted.
    marking: None = None


class Target(_Record):
    """The operational goal, kept separate from the inventory mapping."""

    destination: Label
    requiredItem: Label


class Travel(_Record):
    """One inclusive walking-time window in whole seconds."""

    id: EvidenceId
    min: int = Field(ge=0)
    max: int = Field(ge=0)

    @model_validator(mode="after")
    def _order(self) -> Travel:
        if self.max < self.min:
            raise ValueError(
                f"travel bounds are reversed: min is {self.min} s but max is "
                f"{self.max} s"
            )
        return self


class Clock(_Record):
    """Allowed offsets. Positive means B runs ahead of A by that many seconds."""

    id: EvidenceId
    offsets: list[int] = Field(min_length=1)

    @model_validator(mode="after")
    def _sorted_unique(self) -> Clock:
        duplicates = sorted({value for value in self.offsets if self.offsets.count(value) > 1})
        if duplicates:
            raise ValueError(f"clock offsets repeat: {duplicates}")
        # Ascending enumeration is part of the contract: it keeps candidate order
        # stable when a calibration narrows the set.
        self.offsets = sorted(self.offsets)
        return self


class Calibration(_Record):
    """A narrowed clock range, or an exact flash read off both cameras.

    The exact flash carries ``timeA`` and ``timeB`` and its singleton offset must
    equal ``timeB - timeA``. A blurred read carries the offsets only; a precise
    value is never invented from an unreadable frame.
    """

    id: EvidenceId
    offsets: list[int] = Field(min_length=1)
    timeA: TimeOfDay | None = None
    timeB: TimeOfDay | None = None

    @model_validator(mode="after")
    def _consistent(self) -> Calibration:
        duplicates = sorted({value for value in self.offsets if self.offsets.count(value) > 1})
        if duplicates:
            raise ValueError(f"calibration offsets repeat: {duplicates}")
        self.offsets = sorted(self.offsets)

        if (self.timeA is None) != (self.timeB is None):
            raise ValueError(
                "an exact flash carries both timeA and timeB, or neither"
            )
        if self.timeA is None or self.timeB is None:
            return self

        flash = seconds_of_day(self.timeB) - seconds_of_day(self.timeA)
        if flash < 0:
            raise ValueError(
                "flash times must be on the same day with timeB after timeA; "
                "midnight crossings are not supported"
            )
        if len(self.offsets) != 1:
            raise ValueError(
                "an exact flash carries exactly one offset, the one the two "
                "frames prove"
            )
        if self.offsets[0] != flash:
            raise ValueError(
                f"flash times give +{flash} s but the calibration offset is "
                f"+{self.offsets[0]} s"
            )
        return self


class Witness(_Record):
    """Soft evidence. It annotates scenarios and never changes feasibility.

    An uncertain or unrecognized reference stays ``None`` and the sentence is
    shown verbatim. Nothing here is inferred from the text by the solver.
    """

    id: EvidenceId
    text: str
    marking: str | None = None
    destination: str | None = None


class SolveRequest(_Record):
    """The complete reviewed snapshot: the only body either route accepts."""

    departures: list[Departure]
    arrivals: list[Arrival]
    target: Target
    travel: Travel
    clock: Clock
    calibration: Calibration | None = None
    witness: Witness | None = None

    @model_validator(mode="after")
    def _reviewed(self) -> SolveRequest:
        if len(self.departures) != 2 or len(self.arrivals) != 2:
            raise ValueError(
                "a solve needs exactly two departures and two arrivals, "
                f"got {len(self.departures)} and {len(self.arrivals)}"
            )

        # Evidence ids are cited by the explanation layer, so they are unique
        # across the whole snapshot, not just inside one list.
        ids = [record.id for record in (*self.departures, *self.arrivals)]
        ids += [self.travel.id, self.clock.id]
        if self.calibration is not None:
            ids.append(self.calibration.id)
        if self.witness is not None:
            ids.append(self.witness.id)
        repeated = sorted({value for value in ids if ids.count(value) > 1})
        if repeated:
            raise ValueError(f"evidence ids repeat across the snapshot: {repeated}")

        for departure in self.departures:
            if not departure.marking:
                raise ValueError(
                    f"departure {departure.id} needs its reviewed sticker "
                    "marking before solving"
                )
            if not departure.item:
                raise ValueError(
                    f"departure {departure.id} needs its reviewed inventory item "
                    "before solving"
                )

        items = [departure.item for departure in self.departures]
        if len(set(items)) != len(items):
            raise ValueError(
                "each departure needs a unique inventory key; the same case "
                "cannot be loaded twice"
            )

        destinations = [arrival.destination for arrival in self.arrivals]
        if len(set(destinations)) != len(destinations):
            raise ValueError("arrivals need distinct destinations")

        if self.target.destination not in destinations:
            raise ValueError(
                f"target destination {self.target.destination!r} does not match "
                f"an arrival: {destinations}"
            )
        if self.target.requiredItem not in items:
            raise ValueError(
                f"target required item {self.target.requiredItem!r} is not in the "
                f"inventory: {items}"
            )

        latest_departure = max(seconds_of_day(item.time) for item in self.departures)
        earliest_arrival = min(seconds_of_day(item.time) for item in self.arrivals)
        if earliest_arrival < latest_departure:
            raise ValueError(
                "arrivals must follow every departure on the same day; a "
                "midnight crossing needs review and is not supported"
            )

        return self


# ------------------------------------------------------------------- responses

SolveStatus = Literal["VERIFIED", "MISROUTED", "INCONCLUSIVE", "INCONSISTENT"]


class Leg(BaseModel):
    """One departure paired with one arrival under a shared offset."""

    departureId: str
    arrivalId: str
    #: ``arrival.time - offset - departure.time``, in whole seconds.
    seconds: int


class Scenario(BaseModel):
    """One enumerated row, feasible or rejected.

    ``witnessMatch`` is an independent annotation: it is computed for rejected
    rows too and never feeds back into ``violations``.
    """

    offset: int
    #: Legs in departure-id order.
    legs: list[Leg]
    #: Empty means feasible. ``CALIBRATION`` first, then ``MIN:<id>`` /
    #: ``MAX:<id>`` per failed leg in departure order.
    violations: list[str]
    witnessMatch: bool | None


class SolveResult(BaseModel):
    """Deterministic verdict. The UI never re-derives it and never sees a model.

    ``scenarios`` holds every enumerated row; callers filter on
    ``violations == []`` rather than on array position.
    """

    status: SolveStatus
    feasibleCount: int
    assignmentCount: int
    possibleItems: list[str]
    resolvingOffsets: list[int]
    scenarios: list[Scenario]
