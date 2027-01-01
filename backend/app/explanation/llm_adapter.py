import json
from typing import Protocol, Sequence

import httpx

from app.adapters.llm_client import request_json
from app.config import LLMSettings
from app.explanation.claim_catalog import AllowedClaim
from app.models import SolveRequest, SolveResponse
from app.schemas.explanation import Claim


class ExplanationAdapter(Protocol):
    async def propose(
        self,
        snapshot: SolveRequest,
        result: SolveResponse,
        catalog: Sequence[AllowedClaim],
    ) -> list[Claim]:
        ...


class OpenAICompatibleExplanationAdapter:
    def __init__(self, settings: LLMSettings, transport: httpx.AsyncBaseTransport | None = None):
        self._settings = settings
        self._transport = transport

    async def propose(
        self,
        snapshot: SolveRequest,
        result: SolveResponse,
        catalog: Sequence[AllowedClaim],
    ) -> list[Claim]:
        catalog_payload = [
            {
                "claimId": claim.id,
                "text": claim.text,
                "allowedEvidenceIds": list(claim.evidence_ids),
                "required": claim.required,
            }
            for claim in catalog
        ]
        messages = [
            {
                "role": "system",
                "content": (
                    "You select and order approved claims for a TracerAI explanation. Use only claimId "
                    "values from the catalog and only their allowedEvidenceIds. Never invent claims, "
                    "numbers or citations. Include every required claim. Return only JSON with the "
                    'shape {"claims":[{"claimId":"...","evidenceIds":["..."]}]}.'
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "status": result.status,
                        "target": {
                            "destination": snapshot.target.destination,
                            "requiredItem": snapshot.target.requiredItem,
                        },
                        "result": result.model_dump(),
                        "claims": catalog_payload,
                    },
                    ensure_ascii=False,
                ),
            },
        ]
        payload = await request_json(self._settings, messages, transport=self._transport)
        raw_claims = payload.get("claims")
        if not isinstance(raw_claims, list):
            raise ValueError("Explanation response must contain a claims array")
        by_id = {claim.id: claim for claim in catalog}
        proposed: list[Claim] = []
        for item in raw_claims:
            if not isinstance(item, dict):
                raise ValueError("Each proposed claim must be an object")
            claim_id = item.get("claimId")
            if not isinstance(claim_id, str) or claim_id not in by_id:
                raise ValueError("Model proposed an unknown claim ID")
            evidence_ids = item.get("evidenceIds")
            if not isinstance(evidence_ids, list) or not all(isinstance(eid, str) for eid in evidence_ids):
                raise ValueError("Proposed evidenceIds must be a list of strings")
            allowed = by_id[claim_id]
            proposed.append(Claim(text=allowed.text, evidenceIds=list(evidence_ids)))
        return proposed
