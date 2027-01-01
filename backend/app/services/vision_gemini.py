"""Native Gemini vision adapter (Dev B).

Gemini also speaks the OpenAI shape, but the native ``generateContent`` call is
the one verified against the demo key, so it is first class here::

    POST {base}/models/{model}:generateContent
    x-goog-api-key: <key>
    {"contents": [{"role": "user", "parts": [
        {"text": "<prompt>"},
        {"inlineData": {"mimeType": "image/jpeg", "data": "<base64>"}}]}],
     "generationConfig": {"responseMimeType": "application/json"}}

Environment:

    TRACER_VISION_PROVIDER=gemini
    TRACER_VISION_MODEL=gemini-3.5-flash-lite     # any image-capable model id
    TRACER_VISION_API_KEY=...
    TRACER_VISION_BASE_URL=https://generativelanguage.googleapis.com/v1beta

One request per still, so a confused answer cannot shift evidence ids. The
model returns raw readings only; ``normalize_record`` decides what a record may
contain, which is why the model is never asked to grade its own confidence —
``needsReview`` is computed here, not trusted from the answer.
"""

from __future__ import annotations

import base64
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import httpx

from app.services.vision import ExtractionUnavailable, UploadedFrame
from app.services.vision_openai import ROLE_PROMPTS, SYSTEM_PROMPT, json_object

DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"

_MIME_BY_SUFFIX = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


def _mime(frame: UploadedFrame) -> str:
    return _MIME_BY_SUFFIX.get(Path(frame.filename or "").suffix.lower(), "image/jpeg")


def _answer_text(body: Any) -> str:
    """Join the text parts of the first candidate."""
    try:
        parts = body["candidates"][0]["content"]["parts"]
    except (KeyError, IndexError, TypeError) as error:
        feedback = ""
        if isinstance(body, Mapping):
            detail = body.get("promptFeedback")
            if isinstance(detail, Mapping) and detail.get("blockReason"):
                feedback = f" The prompt was blocked: {detail['blockReason']}."
        raise ExtractionUnavailable(
            "Gemini returned no candidates." + feedback + " Enter the observations manually."
        ) from error
    text = "".join(
        part.get("text", "")
        for part in parts
        if isinstance(part, Mapping) and isinstance(part.get("text"), str)
    )
    if not text.strip():
        raise ExtractionUnavailable(
            "Gemini returned no readable text. Enter the observations manually."
        )
    return text


class GeminiVisionAdapter:
    """Reads one still per request through the native Gemini API."""

    name = "gemini"

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 60.0,
        client: httpx.Client | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self._client = client

    @classmethod
    def from_env(
        cls, values: Mapping[str, str]
    ) -> GeminiVisionAdapter:
        api_key = (values.get("TRACER_VISION_API_KEY") or "").strip()
        model = (values.get("TRACER_VISION_MODEL") or "").strip()
        base_url = (values.get("TRACER_VISION_BASE_URL") or DEFAULT_BASE_URL).strip()
        if not api_key:
            raise ExtractionUnavailable(
                "TRACER_VISION_API_KEY is not set, so nothing was extracted. "
                "Add the Gemini key to the backend environment, or enter the "
                "observations manually."
            )
        if not model:
            raise ExtractionUnavailable(
                "TRACER_VISION_MODEL is not set. Use an image-capable Gemini "
                "model id, for example gemini-3.5-flash-lite."
            )
        return cls(api_key=api_key, model=model, base_url=base_url)

    # --------------------------------------------------------------- calling
    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        client = self._client or httpx.Client(timeout=self.timeout)
        try:
            return {frame.id: self._read(client, frame) for frame in frames}
        finally:
            if self._client is None:
                client.close()

    def _read(self, client: httpx.Client, frame: UploadedFrame) -> Mapping[str, object]:
        prompt = ROLE_PROMPTS.get(frame.role)
        if prompt is None:
            raise ExtractionUnavailable(
                f"Unknown camera role {frame.role!r} for evidence {frame.id!r}."
            )

        payload: dict[str, Any] = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": f"{SYSTEM_PROMPT}\n\n{prompt}"},
                        {
                            "inlineData": {
                                "mimeType": _mime(frame),
                                "data": base64.b64encode(frame.content).decode("ascii"),
                            }
                        },
                    ],
                }
            ],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0,
            },
        }

        try:
            response = client.post(
                f"{self.base_url}/models/{self.model}:generateContent",
                json=payload,
                headers={"x-goog-api-key": self.api_key},
            )
        except httpx.HTTPError as error:
            raise ExtractionUnavailable(
                f"Gemini is unreachable: {error}. Enter the observations manually."
            ) from error

        if response.status_code >= 400:
            raise ExtractionUnavailable(
                f"Gemini answered {response.status_code}: {response.text[:240]}. "
                "Enter the observations manually."
            )

        try:
            body = response.json()
        except ValueError as error:
            raise ExtractionUnavailable(
                "Gemini answered with a non-JSON body. Enter the observations manually."
            ) from error

        return dict(json_object(_answer_text(body)))
