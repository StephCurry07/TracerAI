"""Claim validator (Dev B).

A model may select and order catalog claims; it may not invent a sentence, an
evidence id or a number. Three rules, checked in this order:

1. the claim id exists in the catalog built from the current solve;
2. every cited evidence id exists in the reviewed snapshot *and* is one the
   claim is allowed to cite — a citation by itself never verifies a claim;
3. any text the model returns may not introduce a number or evidence id that the
   approved claim does not contain.

Any failure discards the whole selection and the caller falls back to the
complete deterministic template. Partial approval is not offered on purpose:
the screen must never mix validated and unvalidated prose.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from app.services.claims import Claim, tokens


@dataclass(frozen=True, slots=True)
class Candidate:
    """One claim the model selected, in the order it wants them shown."""

    claim_id: str
    evidence_ids: tuple[str, ...] = ()
    text: str | None = None


@dataclass(frozen=True, slots=True)
class ValidationOutcome:
    mode: Literal["validated", "template"]
    claims: tuple[Claim, ...]
    rejected: tuple[str, ...]


def validate_selection(
    candidates: Sequence[Candidate],
    catalog: Sequence[Claim],
    allowed_evidence: frozenset[str],
) -> ValidationOutcome:
    """Return the approved claims, or a rejection reason per failed rule."""
    by_id = {claim.id: claim for claim in catalog}
    problems: list[str] = []
    accepted: list[Claim] = []
    seen: set[str] = set()

    for candidate in candidates:
        claim = by_id.get(candidate.claim_id)
        if claim is None:
            problems.append(f"unknown claim {candidate.claim_id!r}")
            continue
        if claim.id in seen:
            problems.append(f"{claim.id}: repeated claim")
            continue
        seen.add(claim.id)

        for evidence_id in candidate.evidence_ids:
            if evidence_id not in allowed_evidence:
                problems.append(
                    f"{claim.id}: evidence {evidence_id!r} is not in the snapshot"
                )
                break
            if evidence_id not in claim.evidence_ids:
                problems.append(
                    f"{claim.id}: evidence {evidence_id!r} does not support this claim"
                )
                break

        if candidate.text:
            unsupported = sorted(tokens(candidate.text) - claim.numbers)
            if unsupported:
                problems.append(
                    f"{claim.id}: unsupported value(s) {', '.join(unsupported)}"
                )
                continue

        accepted.append(claim)

    if problems or not accepted:
        return ValidationOutcome("template", (), tuple(problems))
    return ValidationOutcome("validated", tuple(accepted), ())
