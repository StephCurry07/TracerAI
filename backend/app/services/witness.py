"""Testimony extraction (Dev B).

Testimony is *soft* evidence: it annotates a scenario and never changes
feasibility (TECHNICAL_ARCHITECTURE.md). So this module is deliberately
conservative:

* the original statement is always preserved verbatim;
* a marking is emitted only when exactly one known marking is referenced;
* a destination is emitted only when exactly one known destination is
  referenced;
* anything else stays ``None`` and the operator sees the raw sentence.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
import re


@dataclass(frozen=True, slots=True)
class WitnessObservation:
    """Result of reading one statement. ``None`` means unresolved, not absent."""

    id: str
    text: str
    marking: str | None
    destination: str | None

    @property
    def resolved(self) -> bool:
        return self.marking is not None and self.destination is not None

    def as_record(self) -> dict[str, str | None]:
        return {
            "id": self.id,
            "text": self.text,
            "marking": self.marking,
            "destination": self.destination,
        }


def _mentions(statement: str, candidate: str) -> bool:
    """Whole-word, case-insensitive match with a singular/plural tolerance."""
    stem = candidate.lower().rstrip("s")
    pattern = rf"\b{re.escape(stem)}s?\b"
    return re.search(pattern, statement.lower()) is not None


def _single_match(
    statement: str, candidates: Iterable[str]
) -> str | None:
    """The one candidate referenced by the statement, or ``None`` if 0 or 2+."""
    seen: list[str] = []
    for candidate in dict.fromkeys(candidates):
        if candidate and _mentions(statement, candidate):
            seen.append(candidate)
    return seen[0] if len(seen) == 1 else None


def parse_witness(
    statement: str,
    *,
    evidence_id: str,
    markings: Iterable[str],
    destinations: Iterable[str],
) -> WitnessObservation:
    """Read one testimony sentence against the venue's known vocabulary.

    The vocabulary comes from the reviewed extraction (visible desk markings and
    recorded destinations), never from a hardcoded venue table: that is what
    lets the second venue work without code changes.
    """
    clean_markings = [value for value in markings if value]
    clean_destinations = [value for value in destinations if value]
    return WitnessObservation(
        id=evidence_id,
        text=statement,
        marking=_single_match(statement, clean_markings),
        destination=_single_match(statement, clean_destinations),
    )
