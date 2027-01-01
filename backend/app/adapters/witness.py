import re
from collections.abc import Iterable
from typing import Any, Protocol

import httpx

from app.adapters.llm_client import request_json
from app.config import LLMSettings
from app.schemas.extraction import WitnessExtraction


class WitnessAdapter(Protocol):
    async def parse(self, text: str) -> WitnessExtraction:
        ...


def _mentions(statement: str, candidate: str) -> bool:
    stem = candidate.lower().rstrip("s")
    pattern = rf"\b{re.escape(stem)}s?\b"
    return re.search(pattern, statement.lower()) is not None


def _single_match(statement: str, candidates: Iterable[str]) -> str | None:
    seen: list[str] = []
    for candidate in dict.fromkeys(candidates):
        if candidate and _mentions(statement, candidate):
            seen.append(candidate)
    return seen[0] if len(seen) == 1 else None


def parse_witness_text(
    text: str,
    *,
    known_markings: Iterable[str],
    known_destinations: Iterable[str],
    evidence_id: str = "W01",
) -> WitnessExtraction:
    clean_markings = [value for value in known_markings if value]
    clean_destinations = [value for value in known_destinations if value]
    return WitnessExtraction(
        id=evidence_id,
        text=text,
        marking=_single_match(text, clean_markings),
        destination=_single_match(text, clean_destinations),
    )


def _clean_reference(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    return cleaned or None


class OpenAICompatibleWitnessAdapter:
    def __init__(self, settings: LLMSettings, transport: httpx.AsyncBaseTransport | None = None):
        self._settings = settings
        self._transport = transport

    async def parse(self, text: str) -> WitnessExtraction:
        messages = [
            {
                "role": "system",
                "content": (
                    "You extract a witness statement's claimed case marking and destination. Use only "
                    "what the statement explicitly says. If a reference is uncertain or not stated, "
                    'return null for it. Return only JSON with keys "marking" and "destination".'
                ),
            },
            {"role": "user", "content": text},
        ]
        payload = await request_json(self._settings, messages, transport=self._transport)
        return WitnessExtraction(
            id="W01",
            text=text,
            marking=_clean_reference(payload.get("marking")),
            destination=_clean_reference(payload.get("destination")),
        )
