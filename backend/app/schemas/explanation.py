"""Payloads returned by ``/api/explain`` (Dev B).

``claims`` is the only thing the dashboard renders: every claim carries the
text that was approved and the evidence ids it may cite.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict


class ExplainClaim(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    evidenceIds: list[str]


class ExplainResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # "validated" only when every selected claim survived the validator.
    # Anything else is the complete deterministic template.
    mode: Literal["validated", "template"]
    claims: list[ExplainClaim]
