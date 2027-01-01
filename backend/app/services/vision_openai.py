"""OpenAI-compatible vision adapter (Dev B).

One request shape covers every provider this demo needs: OpenAI, Mistral, Groq,
OpenRouter, or a local Ollama / vLLM endpoint. Only the base URL, the model id
and the key change.

The adapter returns *raw* readings. ``normalize_record`` in ``app.services.vision``
still decides what a record is allowed to contain, so a model that invents a
dock marking, a bad timestamp or a destination on a desk frame cannot reach the
screen.

Environment (backend process only, never the browser):

    TRACER_VISION_PROVIDER=openai                 # selects this adapter
    TRACER_VISION_MODEL=gpt-4o-mini               # any multimodal model id
    TRACER_VISION_API_KEY=...                     # omit only for a loopback endpoint
    TRACER_VISION_BASE_URL=https://api.openai.com/v1
    TRACER_VISION_JSON_MODE=0                     # provider without response_format

The prompt asks for ``null`` whenever a value is not visible. A null becomes a
"review needed" field; an invented timestamp becomes a wrong recall decision.
"""

from __future__ import annotations

import base64
from collections.abc import Mapping, Sequence
import json
from pathlib import Path
import re
from typing import Any

import httpx

from app.services.vision import ExtractionUnavailable, UploadedFrame

DEFAULT_BASE_URL = "https://api.openai.com/v1"
DEFAULT_MODEL = "gpt-4o-mini"

SYSTEM_PROMPT = (
    "You read single frames from a two-camera handover record at a warehouse. "
    "Report only what is visibly present in the frame you are given. "
    "If a value is not visible, return null for it. Never guess, never infer "
    "from the order of events, and never invent a timestamp. "
    "Reply with one JSON object and nothing else."
)

_COMMON = (
    " Timestamps are printed on the frame as HH:MM:SS. "
    "Use one lowercase word for names, for example north or circle."
)

#: The one prior we hold about the clocks. It is a fact of the handover, not a
#: guess about the picture: the dock clock runs a few seconds ahead of the desk
#: clock, and the operator's initial range is five to seven seconds.
#:
#: It is stated so the model can *reject* an impossible read, and explicitly so
#: that it does not become an invitation to fill the window in. Constraining the
#: domain helps a legible frame and hurts a blurred one; the sharpness gate in
#: the classical reader stays the veto.
_FLASH_DOMAIN = (
    " The dock clock is known to run a few seconds ahead of the desk clock — "
    "the current range is 5 to 7 seconds — so the same flash reads later on B "
    "than on A. Use that only to reject a reading that cannot be right. "
    "If the digits are not cleanly legible, return null for the time: never "
    "choose a plausible value inside the 5-to-7-second window."
)

ROLE_PROMPTS: dict[str, str] = {
    "desk": (
        "Desk camera frame. Read the timestamp and the sticker on the case."
        ' Reply {"time": "HH:MM:SS" or null, "marking": "<sticker>" or null}.'
        ' If the case is turned away or no sticker is visible, "marking" is null.'
        + _COMMON
    ),
    "dock": (
        "Loading-dock frame. Read the timestamp and the destination label "
        "visible on the van or bay. The case faces away, so its marking is "
        "never visible here."
        ' Reply {"time": "HH:MM:SS" or null, "destination": "<label>" or null}. '
        'Never include a "marking" value.'
        + _COMMON
    ),
    "flashA": (
        "Desk camera frame during a clock flash. Read only the timestamp."
        ' Reply {"time": "HH:MM:SS" or null}.' + _COMMON + _FLASH_DOMAIN
    ),
    "flashB": (
        "Loading-dock camera frame during the same clock flash. Read only the "
        'timestamp. Reply {"time": "HH:MM:SS" or null}.'
        + _COMMON
        + _FLASH_DOMAIN
    ),
}

_MIME_BY_SUFFIX = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}

_LOOPBACK = ("127.0.0.1", "localhost", "0.0.0.0", "[::1]")

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE | re.MULTILINE)


def _data_url(frame: UploadedFrame) -> str:
    suffix = Path(frame.filename or "").suffix.lower()
    mime = _MIME_BY_SUFFIX.get(suffix, "image/jpeg")
    encoded = base64.b64encode(frame.content).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def _is_loopback(url: str) -> bool:
    return any(token in url for token in _LOOPBACK)


def json_object(text: str) -> Mapping[str, Any]:
    """Parse the model's answer, tolerating code fences and stray prose."""
    cleaned = _FENCE.sub("", text).strip()
    try:
        value = json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start == -1 or end <= start:
            raise ExtractionUnavailable(
                "The vision model did not answer with JSON: "
                f"{cleaned[:160]!r}. Enter the observations manually."
            ) from None
        try:
            value = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as error:
            raise ExtractionUnavailable(
                "The vision model answered with unreadable JSON: "
                f"{cleaned[:160]!r}. Enter the observations manually."
            ) from error
    if not isinstance(value, Mapping):
        raise ExtractionUnavailable(
            "The vision model answered with JSON that is not an object. "
            "Enter the observations manually."
        )
    return value


def _message_text(body: Any) -> str:
    try:
        content = body["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as error:
        raise ExtractionUnavailable(
            "The vision provider returned an unexpected response body."
        ) from error
    if isinstance(content, str):
        return content
    # Some gateways return a list of content parts.
    if isinstance(content, list):
        return "".join(
            part.get("text", "")
            for part in content
            if isinstance(part, Mapping) and isinstance(part.get("text"), str)
        )
    raise ExtractionUnavailable(
        "The vision provider returned no readable message content."
    )


class OpenAICompatibleVisionAdapter:
    """Reads one still per request through ``/chat/completions``."""

    name = "openai-compatible"

    def __init__(
        self,
        *,
        api_key: str = "",
        model: str = DEFAULT_MODEL,
        base_url: str = DEFAULT_BASE_URL,
        json_mode: bool = True,
        timeout: float = 60.0,
        client: httpx.Client | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.json_mode = json_mode
        self.timeout = timeout
        # Injectable for tests: no network, no monkeypatching.
        self._client = client

    # ------------------------------------------------------------------ setup
    @classmethod
    def from_env(cls, values: Mapping[str, str]) -> OpenAICompatibleVisionAdapter:
        """Build from the backend environment; fail with a 503-friendly message."""
        api_key = (values.get("TRACER_VISION_API_KEY") or "").strip()
        base_url = (values.get("TRACER_VISION_BASE_URL") or DEFAULT_BASE_URL).strip()
        model = (values.get("TRACER_VISION_MODEL") or DEFAULT_MODEL).strip()
        json_mode = (values.get("TRACER_VISION_JSON_MODE") or "1").strip().lower() not in {
            "0",
            "false",
            "no",
            "off",
        }
        if not api_key and not _is_loopback(base_url):
            raise ExtractionUnavailable(
                "TRACER_VISION_API_KEY is not set, so nothing was extracted. "
                "Add the key to the backend environment, or enter the "
                "observations manually."
            )
        return cls(
            api_key=api_key,
            model=model or DEFAULT_MODEL,
            base_url=base_url or DEFAULT_BASE_URL,
            json_mode=json_mode,
        )

    # --------------------------------------------------------------- calling
    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        """One request per frame, so a confused answer cannot shift ids."""
        client = self._client or httpx.Client(timeout=self.timeout)
        try:
            return {frame.id: self._read(client, frame) for frame in frames}
        finally:
            if self._client is None:
                client.close()

    def _read(
        self, client: httpx.Client, frame: UploadedFrame
    ) -> Mapping[str, object]:
        prompt = ROLE_PROMPTS.get(frame.role)
        if prompt is None:
            raise ExtractionUnavailable(
                f"Unknown camera role {frame.role!r} for evidence {frame.id!r}."
            )

        payload: dict[str, Any] = {
            "model": self.model,
            "temperature": 0,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": _data_url(frame),
                                "detail": "high",
                            },
                        },
                    ],
                },
            ],
        }
        if self.json_mode:
            payload["response_format"] = {"type": "json_object"}

        try:
            response = client.post(
                f"{self.base_url}/chat/completions",
                json=payload,
                headers=self._headers(),
            )
        except httpx.HTTPError as error:
            raise ExtractionUnavailable(
                f"Vision provider {self.base_url} is unreachable: {error}. "
                "Enter the observations manually."
            ) from error

        if response.status_code >= 400:
            raise ExtractionUnavailable(
                f"Vision provider answered {response.status_code}: "
                f"{response.text[:240]}. Enter the observations manually."
            )

        try:
            body = response.json()
        except ValueError as error:
            raise ExtractionUnavailable(
                "Vision provider answered with a non-JSON body. "
                "Enter the observations manually."
            ) from error

        return dict(json_object(_message_text(body)))

    def _headers(self) -> dict[str, str]:
        if not self.api_key:
            return {}
        return {"Authorization": f"Bearer {self.api_key}"}
