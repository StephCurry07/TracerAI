import base64
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol, Sequence

import httpx

from app.adapters.llm_client import LLMUnavailable, request_json
from app.config import LLMSettings
from app.schemas.extraction import ManifestEntry, Observation, ObservationRole
from app.time_utils import is_valid_time

_MIME_BY_SUFFIX = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


@dataclass(frozen=True)
class SourceFrame:
    entry: ManifestEntry
    filename: str
    content: bytes


class VisionAdapter(Protocol):
    async def extract_frame(self, frame: SourceFrame) -> Observation:
        ...


def _clean_text(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    return cleaned or None


def _clean_time(value: Any) -> str | None:
    cleaned = _clean_text(value)
    if cleaned is None or not is_valid_time(cleaned):
        return None
    return cleaned


def normalize_observation(observation: Observation, entry: ManifestEntry) -> Observation:
    time_value = _clean_time(observation.time)
    marking = _clean_text(observation.marking)
    destination = _clean_text(observation.destination)
    role = entry.role
    if role == "desk":
        destination = None
        required_complete = time_value is not None and marking is not None
    elif role == "dock":
        marking = None
        required_complete = time_value is not None and destination is not None
    else:
        marking = None
        destination = None
        required_complete = time_value is not None
    needs_review = bool(observation.needsReview) or not required_complete
    return Observation(
        id=entry.id,
        role=role,
        time=time_value,
        marking=marking,
        destination=destination,
        needsReview=needs_review,
    )


def _image_data_url(filename: str, content: bytes) -> str:
    mime = _MIME_BY_SUFFIX.get(Path(filename).suffix.lower(), "image/png")
    encoded = base64.b64encode(content).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def _prompt_for_role(role: ObservationRole) -> str:
    if role == "desk":
        return (
            "Role: desk (camera A desk still). Extract the visible clock timestamp as HH:MM:SS in "
            '"time" and the visible case marking sticker in "marking". Set "destination" to null. '
            "If time or marking is missing, unreadable or uncertain, set it to null and set "
            '"needsReview" to true. Return only a JSON object with keys time, marking, destination, '
            "needsReview."
        )
    if role == "dock":
        return (
            "Role: dock (camera B loading dock still). Extract the visible clock timestamp as HH:MM:SS "
            'in "time" and the destination label in "destination". The case backs are plain, so '
            '"marking" must be null. If time or destination is missing, unreadable or uncertain, set it '
            'to null and set "needsReview" to true. Return only a JSON object with keys time, marking, '
            "destination, needsReview."
        )
    if role == "flashA":
        return (
            "Role: flashA (camera A flash calibration frame). Extract the visible clock timestamp as "
            'HH:MM:SS in "time". Set "marking" and "destination" to null. If time is unreadable or '
            'uncertain, set it to null and set "needsReview" to true. Return only a JSON object with '
            "keys time, marking, destination, needsReview."
        )
    return (
        "Role: flashB (camera B flash calibration frame). Extract the visible clock timestamp as "
        'HH:MM:SS in "time". Set "marking" and "destination" to null. If time is unreadable or '
        'uncertain, set it to null and set "needsReview" to true. Return only a JSON object with '
        "keys time, marking, destination, needsReview."
    )


def _observation_from_payload(entry: ManifestEntry, payload: dict[str, Any]) -> Observation:
    raw_needs_review = payload.get("needsReview", payload.get("needs_review", False))
    needs_review = raw_needs_review if isinstance(raw_needs_review, bool) else False
    observation = Observation(
        id=entry.id,
        role=entry.role,
        time=_clean_text(payload.get("time")),
        marking=_clean_text(payload.get("marking")),
        destination=_clean_text(payload.get("destination")),
        needsReview=needs_review,
    )
    return normalize_observation(observation, entry)


class OpenAICompatibleVisionAdapter:
    def __init__(self, settings: LLMSettings, transport: httpx.AsyncBaseTransport | None = None):
        self._settings = settings
        self._transport = transport

    async def extract_frame(self, frame: SourceFrame) -> Observation:
        messages = [
            {
                "role": "system",
                "content": (
                    "You extract structured observations from synthetic camera stills for TracerAI. "
                    "Return only a JSON object. Never guess: if a required field is unreadable or "
                    "uncertain, return null for it and set needsReview to true."
                ),
            },
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": _prompt_for_role(frame.entry.role)},
                    {
                        "type": "image_url",
                        "image_url": {"url": _image_data_url(frame.filename, frame.content)},
                    },
                ],
            },
        ]
        payload = await request_json(self._settings, messages, transport=self._transport)
        if not isinstance(payload, dict):
            raise LLMUnavailable("Vision response was not a JSON object")
        return _observation_from_payload(frame.entry, payload)
