"""Explanation pipeline (Dev B).

``solve`` → claim catalog → optional model selection → validator → response.

The ordering matters: the catalog is built *before* the model is asked anything,
so the model can only choose among sentences the solver already supports.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from app.services.claims import all_evidence_ids, build_catalog
from app.services.narrator import NarratorPort
from app.services.templates import RenderedClaim, render_template
from app.services.validator import validate_selection


@dataclass(frozen=True, slots=True)
class Explanation:
    mode: Literal["validated", "template"]
    claims: tuple[RenderedClaim, ...]
    rejected: tuple[str, ...] = ()


def explain_snapshot(
    request: Any,
    result: Any,
    narrator: NarratorPort | None = None,
) -> Explanation:
    """Explain a solve result. Never raises for a model failure."""
    catalog = build_catalog(request, result)

    if narrator is not None:
        try:
            candidates = tuple(narrator.select(catalog))
        except Exception:  # noqa: BLE001 - a model outage must not break the screen
            candidates = ()
        outcome = validate_selection(
            candidates, catalog, all_evidence_ids(request)
        )
        if outcome.mode == "validated" and outcome.claims:
            return Explanation(
                mode="validated",
                claims=tuple(
                    RenderedClaim(text=claim.text, evidence_ids=claim.evidence_ids)
                    for claim in outcome.claims
                ),
                rejected=outcome.rejected,
            )
        return Explanation(
            mode="template",
            claims=tuple(render_template(request, result)),
            rejected=outcome.rejected,
        )

    return Explanation(mode="template", claims=tuple(render_template(request, result)))
