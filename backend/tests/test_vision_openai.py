"""Live vision adapter: request shape, parsing and the failure contract.

No network and no credential: every call goes through ``httpx.MockTransport``,
so the suite stays runnable on a machine with no provider configured.
"""

from __future__ import annotations

import json

import httpx
import pytest

from app.schemas.extraction import ManifestEntry
from app.services.vision import (
    ExtractionUnavailable,
    NullVisionAdapter,
    UploadedFrame,
    build_vision_adapter,
    normalize_record,
)
from app.services.vision_openai import OpenAICompatibleVisionAdapter

ANSWER = '{"time": "16:02:10", "marking": "circle"}'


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


def adapter_for(handler, **kwargs) -> OpenAICompatibleVisionAdapter:
    return OpenAICompatibleVisionAdapter(
        api_key="test-key",
        client=httpx.Client(transport=httpx.MockTransport(handler)),
        **kwargs,
    )


def answer(content: str = ANSWER):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    return handler


# ------------------------------------------------------------- request shape


def test_sends_the_still_as_a_data_url_with_the_bearer_token() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": ANSWER}}]})

    assert adapter_for(handler).extract([frame()]) == {
        "E01": {"time": "16:02:10", "marking": "circle"}
    }
    assert seen["url"].endswith("/chat/completions")
    assert seen["auth"] == "Bearer test-key"
    body = seen["body"]
    assert body["model"]
    assert body["response_format"] == {"type": "json_object"}
    parts = body["messages"][1]["content"]
    assert parts[0]["type"] == "text" and "Desk camera" in parts[0]["text"]
    assert parts[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_each_frame_gets_its_own_request_so_ids_cannot_shift() -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": {"content": ANSWER}}]})

    result = adapter_for(handler).extract(
        [
            frame("desk", "E01", "A1.jpg"),
            frame("dock", "E03", "B1.jpg"),
        ]
    )
    assert set(result) == {"E01", "E03"}
    assert len(calls) == 2
    assert "Loading-dock" in calls[1]["messages"][1]["content"][0]["text"]


def test_json_mode_can_be_switched_off_for_providers_without_it() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": {"content": ANSWER}}]})

    adapter_for(handler, json_mode=False).extract([frame()])
    assert "response_format" not in seen


# --------------------------------------------------------------- the answers


def test_tolerates_a_fenced_answer() -> None:
    fenced = '```json\n{"time": null, "marking": "stripes"}\n```'
    assert adapter_for(answer(fenced)).extract([frame()]) == {
        "E01": {"time": None, "marking": "stripes"}
    }


def test_tolerates_prose_around_the_object() -> None:
    chatty = 'Reading: {"time": "16:02:14", "marking": "stripes"} — done.'
    assert adapter_for(answer(chatty)).extract([frame()])["E01"]["marking"] == "stripes"


def test_a_dock_answer_can_never_carry_a_marking() -> None:
    """The model may invent one; normalize_record is what stops it."""
    invented = '{"time": "16:02:23", "marking": "circle", "destination": "north"}'
    raw = adapter_for(answer(invented)).extract(
        [frame("dock", "E03", "B1.jpg")]
    )
    observation = normalize_record(
        ManifestEntry(id="E03", role="dock"), raw["E03"]
    )
    assert observation.marking is None
    assert observation.destination == "north"
    assert observation.needsReview is False


def test_an_unreadable_timestamp_asks_for_review_instead_of_guessing() -> None:
    vague = '{"time": "around four", "marking": "circle"}'
    raw = adapter_for(answer(vague)).extract([frame()])
    observation = normalize_record(ManifestEntry(id="E01", role="desk"), raw["E01"])
    assert observation.time is None
    assert observation.needsReview is True


# ------------------------------------------------------------ failure modes


def test_provider_error_becomes_extraction_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limited")

    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(handler).extract([frame()])
    assert "429" in str(error.value)


def test_unreachable_provider_becomes_extraction_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route to host", request=request)

    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(handler).extract([frame()])
    assert "unreachable" in str(error.value)


def test_an_answer_that_is_not_json_becomes_extraction_unavailable() -> None:
    with pytest.raises(ExtractionUnavailable) as error:
        adapter_for(answer("I cannot read this image.")).extract([frame()])
    assert "did not answer with JSON" in str(error.value)


# ----------------------------------------------------------------- the seam


def test_a_remote_endpoint_without_a_key_is_unavailable() -> None:
    with pytest.raises(ExtractionUnavailable) as error:
        OpenAICompatibleVisionAdapter.from_env({"TRACER_VISION_PROVIDER": "openai"})
    assert "TRACER_VISION_API_KEY" in str(error.value)


def test_a_loopback_endpoint_needs_no_key() -> None:
    adapter = OpenAICompatibleVisionAdapter.from_env(
        {
            "TRACER_VISION_PROVIDER": "openai",
            "TRACER_VISION_BASE_URL": "http://127.0.0.1:11434/v1",
            "TRACER_VISION_MODEL": "llava",
        }
    )
    assert adapter.api_key == ""
    assert adapter.model == "llava"
    assert adapter.base_url == "http://127.0.0.1:11434/v1"


def test_build_vision_adapter_selects_by_name() -> None:
    assert isinstance(build_vision_adapter({}), NullVisionAdapter)
    with pytest.raises(ExtractionUnavailable):
        build_vision_adapter({"TRACER_VISION_PROVIDER": "some-other-vendor"})
    selected = build_vision_adapter(
        {"TRACER_VISION_PROVIDER": "openai", "TRACER_VISION_API_KEY": "key"}
    )
    assert isinstance(selected, OpenAICompatibleVisionAdapter)


def test_a_misconfigured_provider_answers_503_not_500(monkeypatch) -> None:
    from fastapi import HTTPException

    from app.routers.extract import get_vision_adapter

    monkeypatch.setenv("TRACER_VISION_PROVIDER", "some-other-vendor")
    with pytest.raises(HTTPException) as error:
        get_vision_adapter()
    assert error.value.status_code == 503
    assert "manual" in str(error.value.detail)


def test_the_route_runs_end_to_end_against_a_stubbed_provider(tmp_path) -> None:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.routers import extract as extract_module
    from app.adapters.vision import ServiceVisionAdapter
    from app.cache.extraction_cache import FileExtractionCache

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        text = body["messages"][1]["content"][0]["text"]
        content = (
            '{"time": "16:02:10", "marking": "circle"}'
            if "Desk camera" in text
            else '{"time": "16:02:23", "destination": "north"}'
        )
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    app = FastAPI()
    app.include_router(extract_module.router)
    app.dependency_overrides[extract_module.get_vision_adapter] = (
        lambda: ServiceVisionAdapter(adapter_for(handler))
    )
    app.dependency_overrides[extract_module.get_extraction_cache] = (
        lambda: FileExtractionCache(tmp_path / "cache")
    )

    response = TestClient(app).post(
        "/api/extract",
        files=[
            ("files", ("A1.jpg", b"a1-bytes", "image/jpeg")),
            ("files", ("B1.jpg", b"b1-bytes", "image/jpeg")),
        ],
        data={
            "manifest": json.dumps(
                [{"id": "E01", "role": "desk"}, {"id": "E03", "role": "dock"}]
            )
        },
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "live"
    desk, dock = body["observations"]
    assert (desk["id"], desk["marking"], desk["needsReview"]) == ("E01", "circle", False)
    assert (dock["id"], dock["marking"], dock["destination"]) == ("E03", None, "north")
