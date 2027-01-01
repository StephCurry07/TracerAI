import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.models import SolveRequest
from app.solver import solve

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
FIXTURE_STEMS = sorted(path.stem for path in FIXTURES_DIR.glob("*.json"))


def _fixture(name: str) -> dict:
    return json.loads((FIXTURES_DIR / f"{name}.json").read_text())


def _request(name: str) -> dict:
    return copy.deepcopy(_fixture(name)["request"])


@pytest.mark.parametrize("name", FIXTURE_STEMS)
def test_solve_matches_every_fixture_exactly(name: str) -> None:
    fixture = _fixture(name)
    snapshot = SolveRequest.model_validate(fixture["request"])
    actual = solve(snapshot).model_dump()
    assert actual == fixture["response"]


@pytest.mark.parametrize("name", FIXTURE_STEMS)
def test_solve_route_matches_every_fixture_exactly(client: TestClient, name: str) -> None:
    fixture = _fixture(name)
    response = client.post("/api/solve", json=fixture["request"])
    assert response.status_code == 200
    assert response.json() == fixture["response"]


@pytest.mark.parametrize("name", FIXTURE_STEMS)
def test_shuffling_input_arrays_preserves_result(name: str) -> None:
    fixture = _fixture(name)
    request = copy.deepcopy(fixture["request"])
    request["departures"] = list(reversed(request["departures"]))
    request["arrivals"] = list(reversed(request["arrivals"]))
    actual = solve(SolveRequest.model_validate(request)).model_dump()
    assert actual == fixture["response"]


def test_minute_boundary_uses_full_seconds() -> None:
    request = _request("ambiguous")
    request["departures"][0]["time"] = "16:02:50"
    request["departures"][1]["time"] = "16:02:54"
    request["arrivals"][0]["time"] = "16:03:03"
    request["arrivals"][1]["time"] = "16:03:06"
    actual = solve(SolveRequest.model_validate(request)).model_dump()
    assert actual == _fixture("ambiguous")["response"]


def test_witness_removal_preserves_feasibility_and_clears_annotation() -> None:
    request = _request("witness")
    request["witness"] = None
    result = solve(SolveRequest.model_validate(request)).model_dump()
    expected = _fixture("ambiguous")["response"]
    assert result == expected


def test_removing_calibration_restores_base_offsets() -> None:
    witness_expected = _fixture("witness")["response"]
    for name in ("blurred", "exact", "five"):
        request = _request(name)
        request["calibration"] = None
        actual = solve(SolveRequest.model_validate(request)).model_dump()
        assert actual == witness_expected

    venue2_request = _request("venue2")
    venue2_request["calibration"] = None
    venue2 = solve(SolveRequest.model_validate(venue2_request))
    assert venue2.status == "INCONCLUSIVE"
    assert venue2.feasibleCount == 4
    assert venue2.assignmentCount == 2
    assert venue2.possibleItems == ["mixer", "projector"]
    assert venue2.resolvingOffsets == [6, 7]
    assert sorted({scenario.offset for scenario in venue2.scenarios}) == [5, 6, 7]
    assert all("CALIBRATION" not in scenario.violations for scenario in venue2.scenarios)


def test_cp4_minimum_two_seconds_with_exact_calibration() -> None:
    request = _request("exact")
    request["travel"]["min"] = 2
    result = solve(SolveRequest.model_validate(request))
    assert result.status == "INCONCLUSIVE"
    assert result.feasibleCount == 2
    assert result.assignmentCount == 2
    assert result.possibleItems == ["mixer", "projector"]
    assert result.resolvingOffsets == []
    feasible = [scenario for scenario in result.scenarios if not scenario.violations]
    assert [scenario.offset for scenario in feasible] == [7, 7]
    two_second_scenario = next(
        scenario
        for scenario in feasible
        if any(leg.seconds == 2 for leg in scenario.legs)
    )
    assert two_second_scenario.violations == []


def test_cp4_lower_maximum_to_ten_seconds() -> None:
    request = _request("ambiguous")
    request["travel"]["max"] = 10
    result = solve(SolveRequest.model_validate(request))
    assert result.status == "VERIFIED"
    assert result.feasibleCount == 3
    assert result.assignmentCount == 1
    assert result.possibleItems == ["projector"]
    assert result.resolvingOffsets == [5, 6, 7]
    crossing = next(
        scenario
        for scenario in result.scenarios
        if scenario.offset == 5
        and any(leg.departureId == "E01" and leg.arrivalId == "E04" for leg in scenario.legs)
    )
    assert crossing.violations == ["MAX:E01"]
    feasible_offsets = sorted(
        {scenario.offset for scenario in result.scenarios if not scenario.violations}
    )
    assert feasible_offsets == [5, 6, 7]


def test_inconsistent_case_returns_200_with_zero_survivors(client: TestClient) -> None:
    request = _request("inconsistent")
    response = client.post("/api/solve", json=request)
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "INCONSISTENT"
    assert payload["feasibleCount"] == 0
    assert payload["assignmentCount"] == 0
    assert payload["possibleItems"] == []
    assert payload["resolvingOffsets"] == []
    assert len(payload["scenarios"]) == 6
    assert all(scenario["violations"] for scenario in payload["scenarios"])


def test_reversed_bounds_return_422_then_valid_11_to_11_returns_inconsistent(client: TestClient) -> None:
    request = _request("inconsistent")
    request["travel"]["min"] = 12
    request["travel"]["max"] = 11
    reversed_response = client.post("/api/solve", json=request)
    assert reversed_response.status_code == 422
    detail = reversed_response.json()["detail"]
    assert isinstance(detail, list)
    assert detail

    request["travel"]["min"] = 11
    request["travel"]["max"] = 11
    valid_response = client.post("/api/solve", json=request)
    assert valid_response.status_code == 200
    assert valid_response.json()["status"] == "INCONSISTENT"


@pytest.mark.parametrize(
    "mutate",
    [
        lambda request: request["target"].update({"destination": "west"}),
        lambda request: request["target"].update({"requiredItem": "camera"}),
        lambda request: request["arrivals"][0].update({"id": "E01"}),
        lambda request: request["travel"].update({"id": "E06"}),
        lambda request: request["departures"].pop(),
        lambda request: request["arrivals"].pop(),
        lambda request: request["departures"][0].pop("time"),
        lambda request: request["arrivals"][0].update({"marking": "circle"}),
        lambda request: request["clock"].update({"offsets": [5, 5, 7]}),
        lambda request: request["clock"].update({"offsets": []}),
        lambda request: request["departures"][0].update({"time": "4:02:10"}),
        lambda request: request["departures"][0].update({"time": "25:00:00"}),
        lambda request: request["departures"][1].update({"item": "projector"}),
        lambda request: request["arrivals"][1].update({"destination": "north"}),
        lambda request: request["departures"][0].update({"marking": ""}),
    ],
)
def test_malformed_snapshots_return_422(client: TestClient, mutate) -> None:
    request = _request("ambiguous")
    mutate(request)
    solve_response = client.post("/api/solve", json=request)
    assert solve_response.status_code == 422
    assert solve_response.json()["detail"]
    explain_response = client.post("/api/explain", json=request)
    assert explain_response.status_code == 422


def test_midnight_crossing_is_rejected_for_review(client: TestClient) -> None:
    request = _request("ambiguous")
    request["departures"][0]["time"] = "23:59:50"
    request["departures"][1]["time"] = "23:59:54"
    request["arrivals"][0]["time"] = "00:00:03"
    request["arrivals"][1]["time"] = "00:00:06"
    response = client.post("/api/solve", json=request)
    assert response.status_code == 422
    assert "midnight" in json.dumps(response.json()).lower()


def test_exact_calibration_mismatch_returns_422(client: TestClient) -> None:
    request = _request("exact")
    request["calibration"]["offsets"] = [6]
    response = client.post("/api/solve", json=request)
    assert response.status_code == 422

    request = _request("exact")
    request["calibration"]["timeB"] = None
    response = client.post("/api/solve", json=request)
    assert response.status_code == 422

    request = _request("exact")
    request["calibration"]["offsets"] = [6, 7]
    response = client.post("/api/solve", json=request)
    assert response.status_code == 422


def test_unresolved_witness_references_are_kept_and_return_null_match(client: TestClient) -> None:
    request = _request("witness")
    request["witness"]["marking"] = "diamonds"
    response = client.post("/api/solve", json=request)
    assert response.status_code == 200
    assert all(scenario["witnessMatch"] is None for scenario in response.json()["scenarios"])

    request = _request("witness")
    request["witness"]["destination"] = "west"
    response = client.post("/api/solve", json=request)
    assert response.status_code == 200
    assert all(scenario["witnessMatch"] is None for scenario in response.json()["scenarios"])

    request = _request("witness")
    request["witness"]["marking"] = None
    request["witness"]["destination"] = None
    response = client.post("/api/solve", json=request)
    assert response.status_code == 200
    assert all(scenario["witnessMatch"] is None for scenario in response.json()["scenarios"])


def test_unsorted_clock_offsets_are_sorted_on_the_way_in(client: TestClient) -> None:
    request = _request("ambiguous")
    request["clock"]["offsets"] = [7, 5, 6]
    response = client.post("/api/solve", json=request)
    assert response.status_code == 200
    assert response.json() == _fixture("ambiguous")["response"]
