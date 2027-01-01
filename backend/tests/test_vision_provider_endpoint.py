"""The reader status/settings surface, and the labelled fallback.

The screens use `/api/extract/provider` to say *who read the stills*. It must be
truthful about the provider, the key and the fallback — and must never echo the
credential.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.vision import (
    ExtractionUnavailable,
    FallbackVisionAdapter,
    UploadedFrame,
)
from app.services.vision_settings import clear_runtime, status

ENV_VARS = (
    "TRACER_VISION_PROVIDER",
    "TRACER_VISION_MODEL",
    "TRACER_VISION_API_KEY",
    "TRACER_VISION_BASE_URL",
    "TRACER_VISION_FALLBACK",
)


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    clear_runtime()
    yield TestClient(create_app())
    clear_runtime()


def test_unset_means_the_no_model_reader(client: TestClient) -> None:
    body = client.get("/api/extract/provider").json()
    assert body["provider"] == "classical"
    assert body["hasKey"] is False
    assert body["keySource"] == "none"
    assert body["fallback"] is None


def test_the_ui_can_set_the_reader_and_the_key_never_comes_back(
    client: TestClient,
) -> None:
    response = client.post(
        "/api/extract/provider",
        json={
            "provider": "gemini",
            "model": "gemini-3.5-flash-lite",
            "apiKey": "super-secret-value",
        },
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["provider"] == "gemini"
    assert body["model"] == "gemini-3.5-flash-lite"
    assert body["hasKey"] is True
    assert body["keySource"] == "ui"
    # A model reader gets the no-model reader behind it by default.
    assert body["fallback"] == "classical"
    assert "super-secret-value" not in response.text
    assert "super-secret-value" not in client.get("/api/extract/provider").text


def test_a_reader_that_cannot_be_built_is_rejected_and_nothing_changes(
    client: TestClient,
) -> None:
    response = client.post(
        "/api/extract/provider",
        json={"provider": "gemini", "model": "gemini-3.5-flash-lite"},
    )

    assert response.status_code == 422
    assert "TRACER_VISION_API_KEY" in response.text
    assert client.get("/api/extract/provider").json()["provider"] == "classical"


def test_a_blank_key_keeps_the_one_already_set(client: TestClient) -> None:
    client.post(
        "/api/extract/provider",
        json={"provider": "gemini", "model": "one", "apiKey": "kept"},
    )

    body = client.post(
        "/api/extract/provider",
        json={"provider": "gemini", "model": "two", "apiKey": ""},
    ).json()

    assert body["model"] == "two"
    assert body["keySource"] == "ui"


def test_delete_forgets_the_runtime_reader(client: TestClient) -> None:
    client.post(
        "/api/extract/provider",
        json={"provider": "gemini", "model": "m", "apiKey": "k"},
    )

    body = client.delete("/api/extract/provider").json()

    assert body["provider"] == "classical"
    assert body["keySource"] == "none"


def test_the_environment_is_the_default_and_the_ui_overrides_it(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TRACER_VISION_PROVIDER", "classical")
    assert client.get("/api/extract/provider").json()["provider"] == "classical"

    client.post(
        "/api/extract/provider",
        json={"provider": "gemini", "model": "m", "apiKey": "k"},
    )
    assert client.get("/api/extract/provider").json()["provider"] == "gemini"


# ------------------------------------------------------------------ fallback


class _Reader:
    def __init__(self, name: str, *, fails: bool) -> None:
        self.name = name
        self.fails = fails
        self.calls = 0

    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        self.calls += 1
        if self.fails:
            raise ExtractionUnavailable("gemini answered 429")
        return {frame.id: {"time": "16:02:10"} for frame in frames}


def test_the_fallback_is_used_and_recorded_when_the_primary_fails() -> None:
    clear_runtime()
    adapter = FallbackVisionAdapter(
        _Reader("gemini", fails=True), _Reader("classical", fails=False)
    )

    readings = adapter.extract([])

    assert readings == {}
    reported = status()
    assert reported["lastReader"] == "classical"
    assert "429" in (reported["lastFallbackReason"] or "")


def test_the_fallback_stays_out_of_the_way_when_the_primary_answers() -> None:
    clear_runtime()
    secondary = _Reader("classical", fails=False)
    adapter = FallbackVisionAdapter(_Reader("gemini", fails=False), secondary)

    adapter.extract([])

    assert secondary.calls == 0
    assert status()["lastReader"] == "gemini"
    assert status()["lastFallbackReason"] is None
