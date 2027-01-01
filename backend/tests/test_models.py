"""Request/response schema tests (Dev A). Runnable before the solver exists.

These pin the boundary the rest of the product trusts: the fixtures validate,
the response model round-trips to the fixture bytes, and every "review needed"
field is a 422 instead of a silent default.
"""

from __future__ import annotations

import copy

import pytest
from pydantic import ValidationError

from app.models import SolveRequest, SolveResult, seconds_of_day
from tests.conftest import FIXTURE_NAMES, load_fixture


def snapshot(name: str = "ambiguous") -> dict:
    """A mutable copy of one fixture request."""
    return copy.deepcopy(load_fixture(name)["request"])


def rejection(payload: dict) -> str:
    with pytest.raises(ValidationError) as error:
        SolveRequest.model_validate(payload)
    return " ".join(item["msg"] for item in error.value.errors())


# ----------------------------------------------------------------- wire types


def test_seconds_of_day_crosses_minute_and_hour_boundaries() -> None:
    assert seconds_of_day("16:02:10") == 57_730
    assert seconds_of_day("00:59:59") == 3_599
    assert seconds_of_day("23:59:59") == 86_399
    # One hour apart, not one second apart: the classic seconds-field bug.
    assert seconds_of_day("16:59:59") - seconds_of_day("15:59:59") == 3_600


@pytest.mark.parametrize("name", FIXTURE_NAMES)
def test_every_fixture_request_validates(name: str) -> None:
    request = SolveRequest.model_validate(load_fixture(name)["request"])
    assert len(request.departures) == 2
    assert all(arrival.marking is None for arrival in request.arrivals)
    assert request.clock.offsets == sorted(request.clock.offsets)


@pytest.mark.parametrize("name", FIXTURE_NAMES)
def test_response_model_round_trips_to_the_fixture_bytes(name: str) -> None:
    """The stored response *is* the model dump, field for field."""
    expected = load_fixture(name)["response"]
    assert SolveResult.model_validate(expected).model_dump() == expected


# ------------------------------------------------------------ review required


def test_unreviewed_sticker_blocks_solving() -> None:
    payload = snapshot()
    payload["departures"][0]["marking"] = None
    assert "sticker marking" in rejection(payload)


def test_dock_marking_must_stay_null() -> None:
    payload = snapshot()
    payload["arrivals"][0]["marking"] = "circle"
    assert "None" in rejection(payload) or "null" in rejection(payload)


def test_reversed_bounds_are_rejected() -> None:
    payload = snapshot()
    payload["travel"]["min"] = 11
    payload["travel"]["max"] = 4
    assert "reversed" in rejection(payload)


def test_repeated_evidence_ids_are_rejected() -> None:
    payload = snapshot()
    payload["arrivals"][0]["id"] = payload["departures"][0]["id"]
    assert "repeat" in rejection(payload)


def test_unknown_target_destination_is_rejected() -> None:
    payload = snapshot()
    payload["target"]["destination"] = "east"
    assert "does not match" in rejection(payload)


def test_unknown_required_item_is_rejected() -> None:
    payload = snapshot()
    payload["target"]["requiredItem"] = "tripod"
    assert "not in the inventory" in rejection(payload)


def test_midnight_crossing_is_rejected_for_review() -> None:
    payload = snapshot()
    payload["arrivals"][0]["time"] = "00:00:03"
    payload["arrivals"][1]["time"] = "00:00:06"
    assert "midnight" in rejection(payload)


def test_impossible_but_well_formed_evidence_is_accepted() -> None:
    """11-11 s must reach the solver and answer INCONSISTENT, not 422."""
    SolveRequest.model_validate(load_fixture("inconsistent")["request"])


def test_malformed_wall_clock_is_rejected() -> None:
    payload = snapshot()
    payload["departures"][0]["time"] = "16:02"
    assert "pattern" in rejection(payload)


# ------------------------------------------------------------------ calibration


def test_exact_flash_offset_must_equal_its_two_times() -> None:
    payload = snapshot()
    payload["calibration"] = {
        "id": "E08",
        "offsets": [6],
        "timeA": "16:03:00",
        "timeB": "16:03:07",
    }
    assert "flash times give +7 s" in rejection(payload)


def test_exact_flash_needs_both_frames() -> None:
    payload = snapshot()
    payload["calibration"] = {"id": "E08", "offsets": [7], "timeA": "16:03:00"}
    assert "both timeA and timeB" in rejection(payload)


def test_clock_offsets_are_sorted_on_the_way_in() -> None:
    payload = snapshot()
    payload["clock"]["offsets"] = [7, 5, 6]
    request = SolveRequest.model_validate(payload)
    assert request.clock.offsets == [5, 6, 7]


def test_duplicate_clock_offsets_are_rejected() -> None:
    payload = snapshot()
    payload["clock"]["offsets"] = [5, 5, 7]
    assert "repeat" in rejection(payload)
