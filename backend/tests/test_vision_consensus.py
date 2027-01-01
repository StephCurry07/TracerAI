"""Consensus reading and the confidence gate.

Two rules under test:

* a field survives the cross-check only when both readers agree; a disagreement
  is a review task, never a coin flip;
* a low-confidence OCR reading is not a reading, because a confident wrong time
  is worse than no time.
"""

from __future__ import annotations

import pytest

from app.schemas.extraction import ManifestEntry
from app.services.vision import (
    ConsensusVisionAdapter,
    ExtractionUnavailable,
    UploadedFrame,
    normalize_record,
)
from app.services.vision_classical import MIN_TEXT_SCORE, ClassicalVisionAdapter

pytest.importorskip("cv2", reason="the classical reader needs opencv-python-headless")


class Reader:
    """A minimal VisionAdapter: fixed readings, or a fixed failure."""

    def __init__(self, name: str, readings: dict | None = None, error: str | None = None):
        self.name = name
        self._readings = readings or {}
        self._error = error

    def extract(self, frames):
        if self._error is not None:
            raise ExtractionUnavailable(self._error)
        return {frame.id: dict(self._readings) for frame in frames}


def frame(role: str = "desk", evidence_id: str = "E01") -> UploadedFrame:
    return UploadedFrame(
        entry=ManifestEntry(id=evidence_id, role=role),
        filename="A1.jpg",
        content=b"bytes",
    )


def merged(primary: Reader, secondary: Reader) -> dict:
    return dict(ConsensusVisionAdapter(primary, secondary).extract([frame()])["E01"])


# ------------------------------------------------------------------- agreement


def test_two_readers_that_agree_produce_the_value() -> None:
    reading = {"time": "16:02:10", "marking": "Circle"}

    result = merged(Reader("classical", reading), Reader("gemini", reading))

    assert result["time"] == "16:02:10"
    # Case is normalised before comparison, so "Circle" and "circle" agree.
    assert result["marking"] == "circle"
    assert "reviewNote" not in result


def test_a_disagreement_leaves_the_field_blank_and_says_why() -> None:
    result = merged(
        Reader("classical", {"time": "16:02:10"}),
        Reader("gemini", {"time": "16:02:18"}),
    )

    assert result["time"] is None
    assert "disagree" in result["reviewNote"]
    assert "16:02:10" in result["reviewNote"] and "16:02:18" in result["reviewNote"]


def test_a_field_only_one_reader_saw_is_not_promoted() -> None:
    result = merged(
        Reader("classical", {"time": "16:02:10", "marking": "circle"}),
        Reader("gemini", {"marking": "circle"}),
    )

    assert result["marking"] == "circle"
    assert result["time"] is None
    assert "one reader only" in result["reviewNote"]


def test_an_unavailable_second_reader_does_not_blank_good_evidence() -> None:
    result = merged(
        Reader("classical", {"time": "16:02:10", "marking": "circle"}),
        Reader("gemini", error="Gemini answered 429"),
    )

    assert result["time"] == "16:02:10"
    assert "cross-check did not run" in result["reviewNote"]


def test_a_blank_time_always_reaches_the_ledger_as_review() -> None:
    result = merged(
        Reader("classical", {"time": "16:02:10"}),
        Reader("gemini", {"time": "16:02:18"}),
    )

    observation = normalize_record(ManifestEntry(id="E01", role="desk"), result)

    assert observation.time is None
    assert observation.needsReview is True
    assert "disagree" in (observation.reviewNote or "")


# -------------------------------------------------------------- confidence gate


class StubEngine:
    """Stands in for the local OCR engine, returning one token at one score."""

    def __init__(self, text: str, score: float) -> None:
        self._text = text
        self._score = score

    def __call__(self, _image):
        box = [[0, 10], [10, 10], [10, 20], [0, 20]]
        return ([(box, self._text, self._score)], None)


def test_a_confident_clock_reading_is_kept() -> None:
    adapter = ClassicalVisionAdapter(ocr=StubEngine("16:02:10", 0.99))

    assert adapter._read_clock(None) == "16:02:10"


def test_a_low_confidence_clock_is_treated_as_unreadable() -> None:
    adapter = ClassicalVisionAdapter(ocr=StubEngine("16:02:1O", MIN_TEXT_SCORE - 0.2))

    assert adapter._read_clock(None) is None


def test_a_cross_check_without_a_key_degrades_to_a_note() -> None:
    """Gemini is the only reader that can be unavailable; OCR needs no key."""
    from app.services.vision import build_vision_adapter

    adapter = build_vision_adapter(
        {
            "TRACER_VISION_PROVIDER": "classical",
            "TRACER_VISION_CROSSCHECK": "gemini",
            # No TRACER_VISION_API_KEY, so the second opinion cannot run.
        }
    )

    # Building must succeed: the operator still gets OCR readings with a note.
    assert adapter.name == "classical+gemini"

    import cv2
    import numpy as np

    ok, buffer = cv2.imencode(".jpg", np.full((200, 300, 3), 210, dtype=np.uint8))
    assert ok
    blank = UploadedFrame(
        entry=ManifestEntry(id="E01", role="desk"),
        filename="A1.jpg",
        content=buffer.tobytes(),
    )

    result = dict(adapter.extract([blank])["E01"])
    assert "cross-check did not run" in (result.get("reviewNote") or "")
    assert "TRACER_VISION_API_KEY" in (result.get("reviewNote") or "")
