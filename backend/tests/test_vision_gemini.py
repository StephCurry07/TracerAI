"""Native Gemini adapter: the call shape verified against a real key.

Offline: every request goes through ``httpx.MockTransport``, so the suite needs
no credential and stays runnable on a machine with no provider.
"""

from __future__ import annotations

import base64
import json

import httpx
import pytest

from app.schemas.extraction import ManifestEntry
from app.services.vision import (
    ExtractionUnavailable,
    UploadedFrame,
    build_vision_adapter,
    normalize_record,
)
from app.services.vision_gemini import GeminiVisionAdapter

ANSWER = '{"time": "16:02:10", "marking": "circle"}'
MODEL = "gemini-3.5-flash-lite"


def frame(
    role: str = "desk",
    evidence_id: str = "E01",
    filename: str = "A1.jpg",
    content: bytes = b"jpeg-bytes",
) -> UploadedFrame:
    return UploadedFrame(
        entry=ManifestEntry(id=evidence_id, role=role),
        filename=filename,
        content=content,
    )


def adapter_for(handler, **kwargs) -> GeminiVisionAdapter:
    return GeminiVisionAdapter(
        api_key="test-key",
        model=MODEL,
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        **kwargs,
    )


def answer(text: str = ANSWER):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": text}]}}]},
        )

    return handler


# ------------------------------------------------------------- request shape


def test_posts_the_native_generate_content_body() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers.get("x-goog-api-key")
        seen["body"] = json.loads(request.content)
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": ANSWER}]}}]}
        )

    result = adapter_for(handler).extract([frame()])

    assert result == {"E01": {"time": "16:02:10", "marking": "circle"}}
    assert seen["url"].endswith(f"/models/{MODEL}:generateContent")
    assert seen["key"] == "test-key"
    body = seen["body"]
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    parts = body["contents"][0]["parts"]
    assert "Desk camera" in parts[0]["text"]
    assert parts[1]["inlineData"]["mimeType"] == "image/jpeg"
    assert base64.b64decode(parts[1]["inlineData"]["data"]) == b"jpeg-bytes"


def test_each_frame_is_its_own_request() -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": ANSWER}]}}]}
        )

    result = adapter_for(handler).extract(
        [frame("desk", "E01", "A1.jpg"), frame("dock", "E03", "B1.jpg")]
    )

    assert set(result) == {"E01", "E03"}
    assert len(calls) == 2
    assert "Loading-dock" in calls[1]["contents"][0]["parts"][0]["text"]


# --------------------------------------------------------------- the answer


def test_joins_text_split_over_several_parts() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"content": {"parts": [{"text": '{"time": "16:02:23", '}, {"text": '"destination": "north"}'}]}}
                ]
            },
        )

    assert adapter_for(handler).extract([frame("dock", "E03", "B1.jpg")]) == {
        "E03": {"time": "16:02:23", "destination": "north"}
    }


def test_a_dock_answer_can_never_carry_a_marking() -> None:
    invented = '{"time": "16:02:23", "marking": "circle", "destination": "north"}'
    raw = adapter_for(answer(invented)).extract([frame("dock", "E03", "B1.jpg")])
    observation = normalize_record(ManifestEntry(id="E03", role="dock"), raw["E03"])
    assert observation.marking is None
    assert observation.destination == "north"


# ------------------------------------------------------------ failure modes


def test_provider_error_becomes_extraction_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, text="API key not valid")

    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(handler).extract([frame()])
    assert "400" in str(error.value)


def test_unreachable_provider_becomes_extraction_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route to host", request=request)

    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(handler).extract([frame()])
    assert "unreachable" in str(error.value)


def test_a_blocked_prompt_says_so() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "promptFeedback": {"blockReason": "SAFETY"},
                "candidates": [],
            },
        )

    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(handler).extract([frame()])
    assert "SAFETY" in str(error.value)


def test_a_non_json_answer_is_unavailable() -> None:
    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(answer("I cannot see a timestamp.")).extract([frame()])
    assert "did not answer with JSON" in str(error.value)


# ----------------------------------------------------------------- the seam


def test_from_env_requires_a_key_and_a_model() -> None:
    with pytest.raises(ExtractionUnavailable) as missing_key:
        GeminiVisionAdapter.from_env({"TRACER_VISION_MODEL": MODEL})
    assert "TRACER_VISION_API_KEY" in str(missing_key.value)

    with pytest.raises(ExtractionUnavailable) as missing_model:
        GeminiVisionAdapter.from_env({"TRACER_VISION_API_KEY": "key"})
    assert "TRACER_VISION_MODEL" in str(missing_model.value)


def test_from_env_defaults_the_native_base_url_and_respects_an_override() -> None:
    default = GeminiVisionAdapter.from_env(
        {"TRACER_VISION_API_KEY": "key", "TRACER_VISION_MODEL": MODEL}
    )
    assert default.base_url == "https://generativelanguage.googleapis.com/v1beta"

    overridden = GeminiVisionAdapter.from_env(
        {
            "TRACER_VISION_API_KEY": "key",
            "TRACER_VISION_MODEL": MODEL,
            "TRACER_VISION_BASE_URL": "http://127.0.0.1:9000/v1beta",
        }
    )
    assert overridden.base_url == "http://127.0.0.1:9000/v1beta"


def test_the_factory_selects_gemini_by_name() -> None:
    adapter = build_vision_adapter(
        {
            "TRACER_VISION_PROVIDER": "gemini",
            "TRACER_VISION_MODEL": MODEL,
            "TRACER_VISION_API_KEY": "key",
        }
    )
    assert isinstance(adapter, GeminiVisionAdapter)
    assert adapter.name == "gemini"
