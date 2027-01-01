"""The adapter boundary: untrusted model output becomes a contract-shaped record."""

from __future__ import annotations

import pytest

from app.schemas.extraction import ManifestEntry
from app.services.vision import (
    ExtractionUnavailable,
    NullVisionAdapter,
    build_vision_adapter,
    normalize_record,
)


def entry(role: str, evidence_id: str = "E01") -> ManifestEntry:
    return ManifestEntry(id=evidence_id, role=role)


def test_dock_marking_is_always_null() -> None:
    """A plain back carries no sticker: a model that reports one is ignored."""
    observation = normalize_record(
        entry("dock", "E03"),
        {"time": "16:02:23", "destination": "north", "marking": "stripes"},
    )
    assert observation.marking is None
    assert observation.destination == "north"
    assert observation.needsReview is False


def test_dock_without_destination_needs_review() -> None:
    observation = normalize_record(entry("dock", "E03"), {"time": "16:02:23"})
    assert observation.destination is None
    assert observation.needsReview is True


def test_desk_marking_and_clock_are_kept() -> None:
    observation = normalize_record(
        entry("desk", "E01"),
        {"time": "16:02:10", "marking": "circle", "destination": "north"},
    )
    assert observation.time == "16:02:10"
    assert observation.marking == "circle"
    assert observation.destination is None
    assert observation.needsReview is False


def test_desk_without_marking_needs_review() -> None:
    observation = normalize_record(entry("desk", "E01"), {"time": "16:02:10"})
    assert observation.marking is None
    assert observation.needsReview is True


def test_unreadable_clock_becomes_null_and_asks_for_review() -> None:
    for rubbish in ("4:02 PM", "16:75:00", "", None, 1202):
        observation = normalize_record(entry("desk", "E01"), {"time": rubbish})
        assert observation.time is None
        assert observation.needsReview is True


def test_clock_is_zero_padded() -> None:
    observation = normalize_record(entry("desk", "E01"), {"time": "9:02:10"})
    assert observation.time == "09:02:10"


def test_flash_frames_carry_only_a_time() -> None:
    observation = normalize_record(
        entry("flashA", "E08a"),
        {"time": "16:03:00", "marking": "circle", "destination": "north"},
    )
    assert observation.time == "16:03:00"
    assert observation.marking is None
    assert observation.destination is None


def test_null_adapter_refuses_instead_of_guessing() -> None:
    with pytest.raises(ExtractionUnavailable):
        NullVisionAdapter().extract([])


def test_default_provider_is_null() -> None:
    assert isinstance(build_vision_adapter({}), NullVisionAdapter)


def test_unwired_provider_fails_closed() -> None:
    with pytest.raises(ExtractionUnavailable):
        build_vision_adapter({"TRACER_VISION_PROVIDER": "some-cloud-vision"})
