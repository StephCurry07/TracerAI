"""The seven shared fixtures, exactly (Dev A's CP2 acceptance suite).

Skipped at CP1 so ``pytest -q`` reports the cases as collected-but-pending. The
solver import happens inside each test, so removing the ``pytestmark`` below is
the only edit needed once ``app/solver.py`` lands.

Nothing here may change an expected value: the fixtures are the contract and a
failing assertion means the solver is wrong, not that the expectation is stale.
"""

from __future__ import annotations

import copy

import pytest

from tests.conftest import FIXTURE_NAMES, load_fixture

pytestmark = pytest.mark.skip(reason="CP2: app/solver.py lands in the next commit")


def request_of(name: str) -> dict:
    return copy.deepcopy(load_fixture(name)["request"])


def solve(payload: dict):
    from app.solver import solve as run

    return run(payload)


@pytest.mark.parametrize("name", FIXTURE_NAMES)
def test_fixture_matches_exactly(name: str) -> None:
    case = load_fixture(name)
    assert solve(case["request"]).model_dump() == case["response"]


@pytest.mark.parametrize("name", FIXTURE_NAMES)
def test_input_order_never_changes_the_answer(name: str) -> None:
    """Shuffle both arrays: identity comes from ids, never from arrival order."""
    payload = request_of(name)
    payload["departures"].reverse()
    payload["arrivals"].reverse()
    assert solve(payload).model_dump() == load_fixture(name)["response"]


def test_a_minute_boundary_is_just_an_offset() -> None:
    """Shifting every observation by +60 s leaves every leg unchanged."""
    payload = request_of("ambiguous")
    for record in (*payload["departures"], *payload["arrivals"]):
        hours, minutes, seconds = record["time"].split(":")
        total = int(hours) * 3_600 + int(minutes) * 60 + int(seconds) + 60
        record["time"] = (
            f"{total // 3_600:02d}:{total % 3_600 // 60:02d}:{total % 60:02d}"
        )
    assert solve(payload).model_dump() == load_fixture("ambiguous")["response"]


def test_removing_testimony_changes_no_feasible_route() -> None:
    with_witness = solve(request_of("witness")).model_dump()
    without = solve(request_of("ambiguous")).model_dump()
    assert with_witness["feasibleCount"] == without["feasibleCount"] == 4
    assert with_witness["assignmentCount"] == without["assignmentCount"]
    assert with_witness["possibleItems"] == without["possibleItems"]
    assert with_witness["status"] == without["status"]


def test_removing_calibration_restores_the_original_clock_set() -> None:
    payload = request_of("blurred")
    payload["calibration"] = None
    result = solve(payload).model_dump()
    assert result["feasibleCount"] == 4
    assert result["possibleItems"] == ["mixer", "projector"]
    assert result["resolvingOffsets"] == [6, 7]


def test_lowering_the_minimum_to_two_seconds_keeps_both_assignments() -> None:
    payload = request_of("exact")
    payload["travel"]["min"] = 2
    result = solve(payload).model_dump()
    assert result["feasibleCount"] == 2
    assert result["assignmentCount"] == 2
    assert result["status"] == "INCONCLUSIVE"


def test_lowering_the_maximum_to_ten_seconds_drops_the_crossing_route() -> None:
    payload = request_of("ambiguous")
    payload["travel"]["max"] = 10
    result = solve(payload).model_dump()
    assert result["feasibleCount"] == 3
    assert result["assignmentCount"] == 1
    assert result["status"] == "VERIFIED"


def test_calibration_outside_the_clock_set_is_inconsistent() -> None:
    payload = request_of("ambiguous")
    payload["calibration"] = {"id": "E08", "offsets": [9]}
    result = solve(payload).model_dump()
    assert result["status"] == "INCONSISTENT"
    assert result["feasibleCount"] == 0
    assert all(row["violations"][0] == "CALIBRATION" for row in result["scenarios"])


def test_a_range_settles_identity_only_when_one_item_survives() -> None:
    from app.decision import items_for_offsets

    result = solve(request_of("ambiguous"))
    assert items_for_offsets(result, [5]) == {"mixer", "projector"}
    assert items_for_offsets(result, [6, 7]) == {"projector"}
