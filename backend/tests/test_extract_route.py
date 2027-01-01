"""``/api/extract`` without the shared app: 503, cache replay, 422 mapping."""

from __future__ import annotations

import json

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.routers import extract as extract_module
from app.services.cache import ExtractionCache
from app.services.vision import ExtractionUnavailable, NullVisionAdapter

MANIFEST = [
    {"id": "E01", "role": "desk"},
    {"id": "E02", "role": "desk"},
    {"id": "E03", "role": "dock"},
    {"id": "E04", "role": "dock"},
]

FILES = [
    ("files", ("desk-a.jpg", b"desk-still-a", "image/jpeg")),
    ("files", ("desk-b.jpg", b"desk-still-b", "image/jpeg")),
    ("files", ("dock-a.jpg", b"dock-still-a", "image/jpeg")),
    ("files", ("dock-b.jpg", b"dock-still-b", "image/jpeg")),
]

READINGS = {
    "E01": {"time": "16:02:10", "marking": "circle"},
    "E02": {"time": "16:02:14", "marking": "stripes"},
    # A model that hallucinates a dock marking must be overruled by normalize_record.
    "E03": {"time": "16:02:23", "destination": "north", "marking": "stripes"},
    "E04": {"time": "16:02:26", "destination": "south"},
}


class RecordingAdapter:
    name = "recording"

    def __init__(self, readings: dict[str, dict] | None = None) -> None:
        self.readings = READINGS if readings is None else readings
        self.calls = 0

    def extract(self, frames):
        self.calls += 1
        # A frame missing from this mapping is reported as "nothing returned",
        # which the route must not cache.
        return {
            frame.id: dict(self.readings[frame.id])
            for frame in frames
            if frame.id in self.readings
        }


class ExplodingAdapter:
    name = "exploding"

    def extract(self, frames):
        raise AssertionError("the cache should have answered without the adapter")


def build_client(adapter, cache: ExtractionCache | None = None) -> TestClient:
    app = FastAPI()
    app.include_router(extract_module.router)
    app.dependency_overrides[extract_module.get_vision_adapter] = lambda: adapter
    app.dependency_overrides[extract_module.get_extraction_cache] = (
        lambda: cache if cache is not None else ExtractionCache()
    )
    return TestClient(app)


def post(client: TestClient, manifest=None, files=None):
    return client.post(
        "/api/extract",
        files=FILES if files is None else files,
        data={"manifest": json.dumps(MANIFEST if manifest is None else manifest)},
    )


def test_no_provider_and_nothing_cached_returns_503() -> None:
    response = post(build_client(NullVisionAdapter()))
    assert response.status_code == 503
    detail = response.json()["detail"]
    assert "manually" in detail.lower()


def test_live_extraction_keeps_dock_markings_null() -> None:
    adapter = RecordingAdapter()
    response = post(build_client(adapter), )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "live"
    assert [observation["id"] for observation in body["observations"]] == [
        "E01",
        "E02",
        "E03",
        "E04",
    ]
    dock = [o for o in body["observations"] if o["role"] == "dock"]
    assert dock and all(o["marking"] is None for o in dock)
    assert [o["destination"] for o in dock] == ["north", "south"]
    desk = [o for o in body["observations"] if o["role"] == "desk"]
    assert [o["marking"] for o in desk] == ["circle", "stripes"]
    assert all(o["needsReview"] is False for o in body["observations"])
    assert adapter.calls == 1


def test_cached_extraction_is_replayed_and_labelled_and_needs_no_model() -> None:
    cache = ExtractionCache()
    for (_, (_, content, _)), entry in zip(FILES, MANIFEST, strict=True):
        cache.put(content, entry["role"], READINGS[entry["id"]])

    response = post(build_client(ExplodingAdapter(), cache))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "cached"
    assert all(o["marking"] is None for o in body["observations"] if o["role"] == "dock")


def test_witness_is_parsed_against_the_extracted_vocabulary() -> None:
    client = build_client(RecordingAdapter())
    response = client.post(
        "/api/extract",
        files=FILES,
        data={
            "manifest": json.dumps(MANIFEST),
            "witness_text": "I think the stripes went north.",
            "witness_id": "E07",
        },
    )
    assert response.status_code == 200, response.text
    witness = response.json()["witness"]
    assert witness == {
        "id": "E07",
        "text": "I think the stripes went north.",
        "marking": "stripes",
        "destination": "north",
    }


def test_no_witness_text_means_no_witness_record() -> None:
    response = post(build_client(RecordingAdapter()))
    assert response.json()["witness"] is None


def test_manifest_and_file_count_must_agree() -> None:
    response = post(build_client(RecordingAdapter()), manifest=MANIFEST[:2])
    assert response.status_code == 422
    assert "manifest" in json.dumps(response.json()["detail"])


@pytest.mark.parametrize(
    "manifest",
    [
        [*MANIFEST[:3], {"id": "E01", "role": "dock"}],
        [*MANIFEST[:3], {"id": "E05", "role": "witness"}],
        "not-an-array",
    ],
    ids=["duplicate-id", "unknown-role", "not-an-array"],
)
def test_malformed_manifests_return_422(manifest) -> None:
    response = post(build_client(RecordingAdapter()), manifest=manifest)
    assert response.status_code == 422


def test_invalid_manifest_json_returns_422() -> None:
    client = build_client(RecordingAdapter())
    response = client.post(
        "/api/extract", files=FILES, data={"manifest": "{not json"}
    )
    assert response.status_code == 422


def test_a_frame_the_provider_skips_is_flagged_and_not_cached() -> None:
    adapter = RecordingAdapter({key: value for key, value in READINGS.items() if key != "E04"})
    cache = ExtractionCache()
    client = build_client(adapter, cache)

    first = post(client).json()
    skipped = next(o for o in first["observations"] if o["id"] == "E04")
    assert skipped["destination"] is None
    assert skipped["needsReview"] is True

    post(client)
    assert adapter.calls == 2  # the missing frame is asked for again


def test_adapter_failure_is_not_swallowed() -> None:
    class Failing:
        name = "failing"

        def extract(self, frames):
            raise ExtractionUnavailable("provider timed out")

    response = post(build_client(Failing()))
    assert response.status_code == 503
    assert "provider timed out" in response.json()["detail"]
