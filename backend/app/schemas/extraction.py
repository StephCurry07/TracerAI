"""Payloads owned by the extraction and explanation routes (Dev B).

The shared *solve* contract (departures, arrivals, target, travel, clock,
calibration, witness, scenarios) lives in ``app/models.py`` and belongs to
Dev A. Nothing here duplicates the solver result: these models only describe
what ``/api/extract`` and ``/api/explain`` accept and return.

Keys are camelCase on purpose — they are the wire format described in
TECHNICAL_ARCHITECTURE.md and compared against ``fixtures/*.json``.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel

Role = Literal["desk", "dock", "flashA", "flashB"]


class ManifestEntry(BaseModel):
    """One uploaded file: caller-assigned evidence id plus its camera role."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    role: Role


class Manifest(RootModel[list[ManifestEntry]]):
    """The manifest arrives as one JSON array in file order."""


class Observation(BaseModel):
    """One extracted record.

    Missing values stay ``None``. A dock ``marking`` is always ``None``: plain
    backs carry no readable sticker, and the extractor must never invent one.
    """

    model_config = ConfigDict(extra="forbid")

    id: str
    role: Role
    time: str | None = None
    marking: str | None = None
    destination: str | None = None
    needsReview: bool = False


class WitnessObserved(BaseModel):
    """Testimony. Mirrors the shared ``Witness`` record, string for string.

    ``tests/test_schemas.py`` asserts these keys match ``request.witness`` in
    the fixtures so the two definitions cannot drift.
    """

    model_config = ConfigDict(extra="forbid")

    id: str
    text: str
    marking: str | None = None
    destination: str | None = None


class ExtractResponse(BaseModel):
    observations: list[Observation]
    witness: WitnessObserved | None = None
    mode: Literal["live", "cached"]
