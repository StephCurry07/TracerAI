"""Deterministic explanation template (Dev B).

The fallback that must always exist: the same claims in a fixed order, for every
status. It is rendered by the backend so the offline demo and the live demo show
identical reasoning, and the dashboard keeps its own copy only for when the API
itself is down (FRONTEND.md §6).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.services.claims import Claim, build_catalog


@dataclass(frozen=True, slots=True)
class RenderedClaim:
    text: str
    evidence_ids: tuple[str, ...]


#: Order the operator reads: verdict, scale, what restricted it, what it means,
#: then the one observation worth asking for.
TEMPLATE_ORDER: tuple[str, ...] = (
    "verdict",
    "counts",
    "calibration",
    "offset_groups",
    "assignment",
    "rejection",
    "witness",
    "next_observation",
    "inventory",
)


def render_claims(claims: list[Claim], order: tuple[str, ...]) -> list[RenderedClaim]:
    by_id = {claim.id: claim for claim in claims}
    return [
        RenderedClaim(text=by_id[claim_id].text, evidence_ids=by_id[claim_id].evidence_ids)
        for claim_id in order
        if claim_id in by_id
    ]


def render_template(request: Any, result: Any) -> list[RenderedClaim]:
    """Complete, deterministic explanation for the current solve result."""
    return render_claims(build_catalog(request, result), TEMPLATE_ORDER)
