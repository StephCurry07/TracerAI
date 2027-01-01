"""Narration adapter (Dev B).

The optional language-model seam for explanations: it receives the approved
claim catalog (ids, typed text, allowed evidence ids) and returns a selection
and ordering. It never receives the authority to write new claims, and it never
sees a provider credential from the browser.

With no provider configured the pipeline uses the deterministic template, which
is also the fallback whenever validation fails.

Environment (backend only):

    TRACER_NARRATOR_PROVIDER   "null" (default) | adapter name
    TRACER_NARRATOR_MODEL      provider model identifier
    TRACER_NARRATOR_API_KEY    provider credential
    TRACER_NARRATOR_BASE_URL   optional gateway endpoint
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
import os
from typing import Protocol

from app.services.claims import Claim
from app.services.validator import Candidate


class NarratorPort(Protocol):
    name: str

    def select(self, catalog: Sequence[Claim]) -> Sequence[Candidate]:
        """Choose and order approved claims. Anything else is rejected later."""


class NullNarrator:
    """Default: no model, template only."""

    name = "null"

    def select(self, catalog: Sequence[Claim]) -> Sequence[Candidate]:
        return ()


def build_narrator(env: Mapping[str, str] | None = None) -> NarratorPort:
    """Select a narrator from the environment. Unwired providers fall back."""
    values = os.environ if env is None else env
    provider = (values.get("TRACER_NARRATOR_PROVIDER") or "null").strip().lower()
    if provider in {"", "null", "none", "off"}:
        return NullNarrator()
    # A configured but unwired provider must not silently degrade the demo:
    # the caller logs this and uses the template.
    return NullNarrator()
