import asyncio
import base64
import json
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.adapters.llm_client import LLMUnavailable
from app.adapters.vision import (
    OpenAICompatibleVisionAdapter,
    ServiceVisionAdapter,
    SourceFrame,
)
from app.adapters.witness import OpenAICompatibleWitnessAdapter
from app.cache.extraction_cache import CacheKey, FileExtractionCache
from app.config import LLMSettings, default_cache_dir
from app.dependencies import (
    get_explanation_adapter,
    get_extraction_cache,
    get_extraction_version,
    get_vision_adapter,
    get_witness_adapter,
)
from app.schemas.extraction import ManifestEntry, Observation, WitnessExtraction


def _multipart(
    manifest: list[dict],
    contents: list[bytes] | None = None,
    filenames: list[str] | None = None,
    witness: str | None = None,
    extra_data: dict[str, str] | None = None,
):
    if contents is None:
        contents = [bytes([index]) for index in range(len(manifest))]
    if filenames is None:
        filenames = [f"frame-{index}.png" for index in range(len(manifest))]
    files = [
        ("files", (filename, content, "image/png"))
        for filename, content in zip(filenames, contents)
    ]
    data = {"manifest": json.dumps(manifest)}
    if witness is not None:
        data["witness"] = witness
    if extra_data:
        data.update(extra_data)
    return files, data


class FakeVisionAdapter:
    def __init__(self, observations: dict[str, Observation] | None = None, error: Exception | None = None):
        self.observations = observations or {}
        self.error = error
        self.calls: list[SourceFrame] = []

    async def extract_frame(self, frame: SourceFrame) -> Observation:
        self.calls.append(frame)
        if self.error is not None:
            raise self.error
        observation = self.observations.get(frame.entry.id)
        if observation is not None:
            return observation
        return Observation(id=frame.entry.id, role=frame.entry.role, needsReview=False)


class FakeWitnessAdapter:
    def __init__(
        self,
        marking: str | None = "stripes",
        destination: str | None = "north",
        error: Exception | None = None,
    ):
        self.marking = marking
        self.destination = destination
        self.error = error
        self.calls: list[str] = []

    async def parse(self, text: str) -> WitnessExtraction:
        self.calls.append(text)
        if self.error is not None:
            raise self.error
        return WitnessExtraction(
            id="adapter-id",
            text="adapter text",
            marking=self.marking,
            destination=self.destination,
        )


def _standard_observations() -> dict[str, Observation]:
    return {
        "E01": Observation(
            id="E01",
            role="desk",
            time="16:02:10",
            marking="circle",
            destination="north",
            needsReview=False,
        ),
        "E02": Observation(
            id="E02",
            role="desk",
            time="16:02:14",
            marking="stripes",
            destination=None,
            needsReview=False,
        ),
        "E03": Observation(
            id="E03",
            role="dock",
            time="16:02:23",
            marking="stripes",
            destination="north",
            needsReview=False,
        ),
        "E04": Observation(
            id="E04",
            role="dock",
            time="16:02:26",
            marking="circle",
            destination="south",
            needsReview=False,
        ),
    }


def _manifest() -> list[dict]:
    return [
        {"id": "E01", "role": "desk"},
        {"id": "E02", "role": "desk"},
        {"id": "E03", "role": "dock"},
        {"id": "E04", "role": "dock"},
    ]


def test_file_cache_round_trip_persistence_and_isolation(tmp_path: Path) -> None:
    directory = tmp_path / "cache"
    cache = FileExtractionCache(directory)
    observation = Observation(
        id="E01",
        role="desk",
        time="16:02:10",
        marking="circle",
        needsReview=False,
    )
    key = CacheKey(content_digest="digest-a", role="desk", extraction_version="v1")
    assert cache.get(key) is None
    cache.put(key, observation)
    assert cache.get(key) == observation
    assert FileExtractionCache(directory).get(key) == observation

    assert cache.get(CacheKey("digest-b", "desk", "v1")) is None
    assert cache.get(CacheKey("digest-a", "dock", "v1")) is None
    assert cache.get(CacheKey("digest-a", "desk", "v2")) is None

    witness = WitnessExtraction(id="W01", text="stripes went north", marking="stripes", destination="north")
    witness_key = CacheKey(content_digest="text-digest", role="witness", extraction_version="v1")
    cache.put(witness_key, witness)
    assert cache.get(witness_key) == witness
    assert cache.get(CacheKey("text-digest", "desk", "v1")) is None

    for stored_file in directory.glob("*.json"):
        stored_file.write_text("not json", encoding="utf-8")
    assert cache.get(key) is None
    assert cache.get(witness_key) is None


def test_llm_settings_and_cache_dir_from_environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("TRACER_LLM_API_KEY", raising=False)
    monkeypatch.delenv("TRACER_LLM_MODEL", raising=False)
    monkeypatch.delenv("TRACER_LLM_BASE_URL", raising=False)
    monkeypatch.delenv("TRACER_CACHE_DIR", raising=False)
    assert LLMSettings.from_env() is None

    monkeypatch.setenv("TRACER_LLM_API_KEY", "key")
    assert LLMSettings.from_env() is None

    monkeypatch.setenv("TRACER_LLM_MODEL", "model-name")
    settings = LLMSettings.from_env()
    assert settings == LLMSettings(
        api_key="key",
        model="model-name",
        base_url="https://api.openai.com/v1",
    )

    monkeypatch.setenv("TRACER_LLM_BASE_URL", "https://provider.example/v1/")
    assert LLMSettings.from_env().base_url == "https://provider.example/v1/"

    monkeypatch.setenv("TRACER_CACHE_DIR", str(tmp_path / "custom-cache"))
    assert default_cache_dir() == tmp_path / "custom-cache"


def test_dependency_factories_follow_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TRACER_LLM_API_KEY", raising=False)
    monkeypatch.delenv("TRACER_LLM_MODEL", raising=False)
    monkeypatch.delenv("TRACER_VISION_PROVIDER", raising=False)
    default_vision = get_vision_adapter()
    assert isinstance(default_vision, ServiceVisionAdapter)
    assert default_vision.name == "classical"
    assert get_witness_adapter() is None
    assert get_explanation_adapter() is None

    monkeypatch.setenv("TRACER_VISION_PROVIDER", "null")
    assert get_vision_adapter() is None
    monkeypatch.delenv("TRACER_VISION_PROVIDER")

    monkeypatch.setenv("TRACER_LLM_API_KEY", "test-key")
    monkeypatch.setenv("TRACER_LLM_MODEL", "test-model")
    # LLM credentials must never choose the camera reader: a Gemini key left in
    # the environment has to stay out of api.openai.com.
    assert get_vision_adapter().name == "classical"
    assert isinstance(get_witness_adapter(), OpenAICompatibleWitnessAdapter)
    from app.explanation.llm_adapter import OpenAICompatibleExplanationAdapter

    assert isinstance(get_explanation_adapter(), OpenAICompatibleExplanationAdapter)


def test_llm_variables_never_select_the_camera_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TRACER_VISION_PROVIDER", raising=False)
    monkeypatch.setenv("TRACER_LLM_API_KEY", "a-gemini-key")
    monkeypatch.setenv("TRACER_LLM_MODEL", "gemini-3.5-flash-lite")

    adapter = get_vision_adapter()

    assert adapter is not None
    assert adapter.name == "classical"


def test_gemini_is_selected_by_name_through_the_dependency(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TRACER_VISION_PROVIDER", "gemini")
    monkeypatch.setenv("TRACER_VISION_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setenv("TRACER_VISION_API_KEY", "key")

    adapter = get_vision_adapter()

    assert isinstance(adapter, ServiceVisionAdapter)
    assert adapter.name == "gemini+classical"


def test_explicit_vision_provider_selection(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TRACER_VISION_PROVIDER", "classical")
    classical = get_vision_adapter()
    assert isinstance(classical, ServiceVisionAdapter)
    assert classical.name == "classical"

    monkeypatch.setenv("TRACER_VISION_PROVIDER", "openai")
    monkeypatch.setenv("TRACER_VISION_API_KEY", "test-key")
    compatible = get_vision_adapter()
    assert isinstance(compatible, ServiceVisionAdapter)
    # A model reader carries the no-model reader behind it unless told otherwise.
    assert compatible.name == "openai-compatible+classical"

    monkeypatch.setenv("TRACER_VISION_FALLBACK", "off")
    assert get_vision_adapter().name == "openai-compatible"
    monkeypatch.delenv("TRACER_VISION_FALLBACK")

    monkeypatch.setenv("TRACER_VISION_PROVIDER", "unknown-provider")
    with pytest.raises(HTTPException) as error:
        get_vision_adapter()
    assert error.value.status_code == 503
    assert "manual" in str(error.value.detail).lower()


def test_vision_adapter_sends_image_and_normalizes_desk_frame() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["headers"] = dict(request.headers)
        captured["payload"] = json.loads(request.content)
        content = json.dumps(
            {
                "time": "16:02:10",
                "marking": "circle",
                "destination": "north",
                "needsReview": False,
            }
        )
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    settings = LLMSettings(api_key="test-key", model="vision-model", base_url="https://example.test/v1")
    adapter = OpenAICompatibleVisionAdapter(settings, transport=httpx.MockTransport(handler))
    frame = SourceFrame(
        entry=ManifestEntry(id="E01", role="desk"),
        filename="desk.png",
        content=b"desk-image-bytes",
    )
    observation = asyncio.run(adapter.extract_frame(frame))
    assert observation == Observation(
        id="E01",
        role="desk",
        time="16:02:10",
        marking="circle",
        destination=None,
        needsReview=False,
    )
    assert captured["url"] == "https://example.test/v1/chat/completions"
    assert captured["headers"]["authorization"] == "Bearer test-key"
    assert captured["payload"]["model"] == "vision-model"
    assert captured["payload"]["temperature"] == 0
    user_content = captured["payload"]["messages"][1]["content"]
    assert "desk" in user_content[0]["text"].lower()
    expected_url = "data:image/png;base64," + base64.b64encode(b"desk-image-bytes").decode("ascii")
    assert user_content[1]["image_url"]["url"] == expected_url


@pytest.mark.parametrize(
    "role,payload,expected_marking,expected_destination,expected_time,expected_review",
    [
        (
            "dock",
            {"time": "16:02:23", "marking": "stripes", "destination": "north", "needsReview": False},
            None,
            "north",
            "16:02:23",
            False,
        ),
        (
            "dock",
            {"time": "16:02:23", "marking": None, "destination": None, "needsReview": False},
            None,
            None,
            "16:02:23",
            True,
        ),
        (
            "desk",
            {"time": "bad-time", "marking": "circle", "destination": None, "needsReview": False},
            "circle",
            None,
            None,
            True,
        ),
        (
            "desk",
            {"time": "16:02:10", "marking": None, "destination": None, "needsReview": False},
            None,
            None,
            "16:02:10",
            True,
        ),
        (
            "flashA",
            {"time": "16:03:00", "marking": "circle", "destination": "north", "needsReview": False},
            None,
            None,
            "16:03:00",
            False,
        ),
        (
            "flashB",
            {"time": None, "marking": None, "destination": None, "needsReview": False},
            None,
            None,
            None,
            True,
        ),
    ],
)
def test_vision_adapter_enforces_role_rules_and_review_flags(
    role: str,
    payload: dict,
    expected_marking: str | None,
    expected_destination: str | None,
    expected_time: str | None,
    expected_review: bool,
) -> None:
    content = "```json\n" + json.dumps(payload) + "\n```"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    settings = LLMSettings(api_key="key", model="model")
    adapter = OpenAICompatibleVisionAdapter(settings, transport=httpx.MockTransport(handler))
    frame = SourceFrame(
        entry=ManifestEntry(id="E09", role=role),
        filename="frame.jpg",
        content=b"image",
    )
    observation = asyncio.run(adapter.extract_frame(frame))
    assert observation.id == "E09"
    assert observation.role == role
    assert observation.marking == expected_marking
    assert observation.destination == expected_destination
    assert observation.time == expected_time
    assert observation.needsReview is expected_review


def test_vision_adapter_surfaces_provider_and_parsing_errors() -> None:
    settings = LLMSettings(api_key="secret-key", model="model")
    frame = SourceFrame(
        entry=ManifestEntry(id="E01", role="desk"),
        filename="desk.png",
        content=b"image",
    )

    def error_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "boom"})

    adapter = OpenAICompatibleVisionAdapter(settings, transport=httpx.MockTransport(error_handler))
    with pytest.raises(LLMUnavailable) as exc_info:
        asyncio.run(adapter.extract_frame(frame))
    assert "secret-key" not in str(exc_info.value)

    def non_json_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "not json"}}]})

    adapter = OpenAICompatibleVisionAdapter(settings, transport=httpx.MockTransport(non_json_handler))
    with pytest.raises(LLMUnavailable):
        asyncio.run(adapter.extract_frame(frame))

    def empty_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={})

    adapter = OpenAICompatibleVisionAdapter(settings, transport=httpx.MockTransport(empty_handler))
    with pytest.raises(LLMUnavailable):
        asyncio.run(adapter.extract_frame(frame))


def test_witness_adapter_parses_and_trims_references() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["payload"] = json.loads(request.content)
        content = json.dumps({"marking": " stripes ", "destination": "north"})
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    settings = LLMSettings(api_key="key", model="model")
    adapter = OpenAICompatibleWitnessAdapter(settings, transport=httpx.MockTransport(handler))
    text = "I think the stripes went north."
    witness = asyncio.run(adapter.parse(text))
    assert witness == WitnessExtraction(
        id="W01",
        text=text,
        marking="stripes",
        destination="north",
    )
    assert captured["payload"]["messages"][1]["content"] == text

    def null_handler(request: httpx.Request) -> httpx.Response:
        content = json.dumps({"marking": "", "destination": None})
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    adapter = OpenAICompatibleWitnessAdapter(settings, transport=httpx.MockTransport(null_handler))
    witness = asyncio.run(adapter.parse("Not sure what left."))
    assert witness.marking is None
    assert witness.destination is None
    assert witness.text == "Not sure what left."


def test_extract_live_then_cached_and_never_reuses_different_image(
    app: FastAPI,
    client: TestClient,
) -> None:
    vision = FakeVisionAdapter(_standard_observations())
    witness_adapter = FakeWitnessAdapter()
    app.dependency_overrides[get_vision_adapter] = lambda: vision
    app.dependency_overrides[get_witness_adapter] = lambda: witness_adapter
    manifest = _manifest()
    contents = [b"desk-1", b"desk-2", b"dock-1", b"dock-2"]
    witness_text = "I think the stripes went north."
    files, data = _multipart(manifest, contents=contents, witness=witness_text)

    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "live"
    assert [observation["id"] for observation in payload["observations"]] == ["E01", "E02", "E03", "E04"]
    assert [observation["role"] for observation in payload["observations"]] == [
        "desk",
        "desk",
        "dock",
        "dock",
    ]
    assert payload["observations"][0]["marking"] == "circle"
    assert payload["observations"][0]["destination"] is None
    assert payload["observations"][2]["marking"] is None
    assert payload["observations"][3]["marking"] is None
    assert payload["observations"][2]["destination"] == "north"
    assert all(observation["needsReview"] is False for observation in payload["observations"])
    assert payload["witness"] == {
        "id": "W01",
        "text": witness_text,
        "marking": "stripes",
        "destination": "north",
    }
    assert len(vision.calls) == 4
    assert witness_adapter.calls == []

    failing_vision = FakeVisionAdapter(error=RuntimeError("model offline"))
    failing_witness = FakeWitnessAdapter(error=RuntimeError("model offline"))
    app.dependency_overrides[get_vision_adapter] = lambda: failing_vision
    app.dependency_overrides[get_witness_adapter] = lambda: failing_witness
    files_cached, data_cached = _multipart(manifest, contents=contents, witness=witness_text)
    cached_response = client.post("/api/extract", files=files_cached, data=data_cached)
    assert cached_response.status_code == 200
    cached_payload = cached_response.json()
    assert cached_payload["mode"] == "cached"
    assert cached_payload["observations"] == payload["observations"]
    assert cached_payload["witness"] == payload["witness"]
    assert failing_vision.calls == []
    assert failing_witness.calls == []

    app.dependency_overrides[get_vision_adapter] = lambda: None
    app.dependency_overrides[get_witness_adapter] = lambda: None
    changed_contents = [b"desk-1", b"desk-2", b"dock-1", b"different-dock-image"]
    files_changed, data_changed = _multipart(manifest, contents=changed_contents, witness=witness_text)
    changed_response = client.post("/api/extract", files=files_changed, data=data_changed)
    assert changed_response.status_code == 503
    assert "manual" in changed_response.json()["detail"].lower()

    role_changed_files, role_changed_data = _multipart(
        [{"id": "E01", "role": "dock"}],
        contents=[b"desk-1"],
    )
    role_changed = client.post("/api/extract", files=role_changed_files, data=role_changed_data)
    assert role_changed.status_code == 503

    renamed_files, renamed_data = _multipart(
        [{"id": "E99", "role": "desk"}],
        contents=[b"desk-1"],
    )
    renamed = client.post("/api/extract", files=renamed_files, data=renamed_data)
    assert renamed.status_code == 200
    renamed_payload = renamed.json()
    assert renamed_payload["mode"] == "cached"
    assert renamed_payload["observations"][0]["id"] == "E99"
    assert renamed_payload["observations"][0]["marking"] == "circle"
    assert renamed_payload["witness"] is None


def test_extract_returns_503_without_adapter_or_cache(app: FastAPI, client: TestClient) -> None:
    files, data = _multipart(_manifest())
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 503
    assert "manual" in response.json()["detail"].lower()


def test_extract_witness_parses_offline_without_model(
    app: FastAPI,
    client: TestClient,
) -> None:
    vision = FakeVisionAdapter(_standard_observations())
    app.dependency_overrides[get_vision_adapter] = lambda: vision
    app.dependency_overrides[get_witness_adapter] = lambda: None
    witness_text = "I think the stripes went north."
    files, data = _multipart(_manifest(), witness=witness_text)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "live"
    assert payload["witness"] == {
        "id": "W01",
        "text": witness_text,
        "marking": "stripes",
        "destination": "north",
    }

    app.dependency_overrides[get_vision_adapter] = lambda: None
    files, data = _multipart(_manifest(), witness=witness_text)
    cached_response = client.post("/api/extract", files=files, data=data)
    assert cached_response.status_code == 200
    cached_payload = cached_response.json()
    assert cached_payload["mode"] == "cached"
    assert cached_payload["witness"] == payload["witness"]


def test_extract_preserves_unresolved_witness_without_model(
    app: FastAPI,
    client: TestClient,
) -> None:
    app.dependency_overrides[get_vision_adapter] = lambda: FakeVisionAdapter(
        _standard_observations()
    )
    app.dependency_overrides[get_witness_adapter] = lambda: None
    witness_text = "Someone carried a case out, I did not see which."
    files, data = _multipart(_manifest(), witness=witness_text)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    assert response.json()["witness"] == {
        "id": "W01",
        "text": witness_text,
        "marking": None,
        "destination": None,
    }


def test_extract_accepts_witness_text_alias_and_witness_id(
    app: FastAPI,
    client: TestClient,
) -> None:
    app.dependency_overrides[get_vision_adapter] = lambda: FakeVisionAdapter(
        _standard_observations()
    )
    app.dependency_overrides[get_witness_adapter] = lambda: None
    files, data = _multipart(
        _manifest(),
        extra_data={"witness_text": "Stripes went north.", "witness_id": "E07"},
    )
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    assert response.json()["witness"] == {
        "id": "E07",
        "text": "Stripes went north.",
        "marking": "stripes",
        "destination": "north",
    }


def test_extract_llm_witness_refines_unresolved_phrase_and_caches(
    app: FastAPI,
    client: TestClient,
) -> None:
    vision = FakeVisionAdapter(_standard_observations())
    witness_adapter = FakeWitnessAdapter(marking="stripes", destination="north")
    app.dependency_overrides[get_vision_adapter] = lambda: vision
    app.dependency_overrides[get_witness_adapter] = lambda: witness_adapter
    witness_text = "The striped one went north."
    files, data = _multipart(_manifest(), witness=witness_text)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "live"
    assert payload["witness"]["marking"] == "stripes"
    assert payload["witness"]["destination"] == "north"
    assert witness_adapter.calls == [witness_text]

    app.dependency_overrides[get_vision_adapter] = lambda: None
    app.dependency_overrides[get_witness_adapter] = lambda: None
    files, data = _multipart(_manifest(), witness=witness_text)
    cached_response = client.post("/api/extract", files=files, data=data)
    assert cached_response.status_code == 200
    cached_payload = cached_response.json()
    assert cached_payload["mode"] == "cached"
    assert cached_payload["witness"] == payload["witness"]


def test_extract_filters_unrecognized_witness_references(
    app: FastAPI,
    client: TestClient,
) -> None:
    vision = FakeVisionAdapter(_standard_observations())
    app.dependency_overrides[get_vision_adapter] = lambda: vision

    app.dependency_overrides[get_witness_adapter] = lambda: FakeWitnessAdapter(
        marking="Star",
        destination="North",
    )
    files, data = _multipart(_manifest(), witness="The star went north.")
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    witness = response.json()["witness"]
    assert witness == {
        "id": "W01",
        "text": "The star went north.",
        "marking": None,
        "destination": "north",
    }

    app.dependency_overrides[get_witness_adapter] = lambda: FakeWitnessAdapter(
        marking="Stripes",
        destination="South",
    )
    files, data = _multipart(_manifest(), witness="Stripes went south.")
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    witness = response.json()["witness"]
    assert witness["marking"] == "stripes"
    assert witness["destination"] == "south"


def test_extract_flags_review_for_missing_required_fields(
    app: FastAPI,
    client: TestClient,
) -> None:
    observations = _standard_observations()
    observations["E01"] = Observation(
        id="E01",
        role="desk",
        time="16:02:10",
        marking=None,
        needsReview=False,
    )
    observations["E02"] = Observation(
        id="E02",
        role="desk",
        time="bad",
        marking="stripes",
        needsReview=False,
    )
    observations["E03"] = Observation(
        id="E03",
        role="dock",
        time="16:02:23",
        destination=None,
        needsReview=False,
    )
    observations["E04"] = Observation(
        id="E04",
        role="dock",
        time="16:02:26",
        marking="circle",
        destination="south",
        needsReview=True,
    )
    app.dependency_overrides[get_vision_adapter] = lambda: FakeVisionAdapter(observations)
    files, data = _multipart(_manifest())
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    payload = response.json()
    assert [observation["needsReview"] for observation in payload["observations"]] == [
        True,
        True,
        True,
        True,
    ]
    assert payload["observations"][1]["time"] is None
    assert payload["observations"][2]["marking"] is None
    assert payload["witness"] is None


def test_extract_flash_roles_and_empty_witness_omitted(app: FastAPI, client: TestClient) -> None:
    manifest = _manifest() + [
        {"id": "E08", "role": "flashA"},
        {"id": "E09", "role": "flashB"},
    ]
    observations = _standard_observations()
    observations["E08"] = Observation(
        id="E08",
        role="flashA",
        time="16:03:00",
        marking="circle",
        destination="north",
        needsReview=False,
    )
    observations["E09"] = Observation(
        id="E09",
        role="flashB",
        time="16:03:07",
        marking=None,
        destination=None,
        needsReview=False,
    )
    app.dependency_overrides[get_vision_adapter] = lambda: FakeVisionAdapter(observations)
    files, data = _multipart(manifest, witness="   ")
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    payload = response.json()
    assert payload["witness"] is None
    assert [observation["role"] for observation in payload["observations"][-2:]] == ["flashA", "flashB"]
    assert payload["observations"][-2]["time"] == "16:03:00"
    assert payload["observations"][-2]["marking"] is None
    assert payload["observations"][-2]["destination"] is None
    assert payload["observations"][-1]["time"] == "16:03:07"


def test_extract_adapter_failure_returns_503(app: FastAPI, client: TestClient) -> None:
    app.dependency_overrides[get_vision_adapter] = lambda: FakeVisionAdapter(
        error=RuntimeError("provider down")
    )
    files, data = _multipart(_manifest())
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 503


def test_extract_cache_version_isolation(app: FastAPI, client: TestClient) -> None:
    vision = FakeVisionAdapter(_standard_observations())
    app.dependency_overrides[get_vision_adapter] = lambda: vision
    files, data = _multipart(_manifest())
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    assert response.json()["mode"] == "live"

    app.dependency_overrides[get_vision_adapter] = lambda: None
    app.dependency_overrides[get_extraction_version] = lambda: "v2"
    files, data = _multipart(_manifest())
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 503


def test_extract_cache_write_failure_still_returns_live_result(
    app: FastAPI,
    client: TestClient,
) -> None:
    class FailingWriteCache:
        def get(self, key):
            return None

        def put(self, key, value):
            raise OSError("disk full")

    app.dependency_overrides[get_extraction_cache] = lambda: FailingWriteCache()
    app.dependency_overrides[get_vision_adapter] = lambda: FakeVisionAdapter(_standard_observations())
    files, data = _multipart(_manifest())
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 200
    assert response.json()["mode"] == "live"
    assert len(response.json()["observations"]) == 4
