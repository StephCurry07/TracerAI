"""CP1 shell: the shared app imports, documents and validates all three routes.

These assertions stay true after the solver lands, so nothing here has to be
rewritten at CP2: they test the wiring and the schema, not a stub response.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import FIXTURE_NAMES, load_fixture

client = TestClient(app)

ROUTES = ("/api/extract", "/api/solve", "/api/explain")


def spec() -> dict:
    response = client.get("/openapi.json")
    assert response.status_code == 200, response.text
    return response.json()


def test_docs_serves_swagger_ui() -> None:
    response = client.get("/docs")
    assert response.status_code == 200
    assert "swagger" in response.text.lower()


def test_all_three_routes_are_registered() -> None:
    paths = spec()["paths"]
    for route in ROUTES:
        assert route in paths, f"{route} missing from /docs"
        assert "post" in paths[route]


def test_solve_documents_the_shared_request_model() -> None:
    body = spec()["paths"]["/api/solve"]["post"]["requestBody"]
    schema = body["content"]["application/json"]["schema"]
    assert schema["$ref"].endswith("/SolveRequest")


def test_solve_documents_the_fixture_response_model() -> None:
    ok = spec()["paths"]["/api/solve"]["post"]["responses"]["200"]
    schema = ok["content"]["application/json"]["schema"]
    assert schema["$ref"].endswith("/SolveResult")


def test_solve_documents_the_four_verdicts() -> None:
    """Four verdicts, no `INCOMPLETE`: that one is a UI state, not a solver one."""
    components = spec()["components"]["schemas"]
    status = components["SolveResult"]["properties"]["status"]
    assert set(status["enum"]) == {
        "VERIFIED",
        "MISROUTED",
        "INCONCLUSIVE",
        "INCONSISTENT",
    }


def test_malformed_snapshot_answers_422_not_a_verdict() -> None:
    payload = load_fixture("ambiguous")["request"]
    payload["travel"]["min"] = 11
    payload["travel"]["max"] = 4

    response = client.post("/api/solve", json=payload)

    assert response.status_code == 422
    assert isinstance(response.json()["detail"], list)
    assert "reversed" in response.text


def test_unreviewed_snapshot_answers_422() -> None:
    payload = load_fixture("ambiguous")["request"]
    payload["departures"][1]["marking"] = None

    response = client.post("/api/solve", json=payload)

    assert response.status_code == 422
    assert "sticker marking" in response.text


@pytest.mark.parametrize("name", FIXTURE_NAMES)
def test_solve_answers_the_fixture_exactly_over_http(name: str) -> None:
    """The wire result *is* the stored response: no re-derivation on the way out."""
    case = load_fixture(name)
    response = client.post("/api/solve", json=case["request"])
    assert response.status_code == 200, response.text
    assert response.json() == case["response"]


def test_impossible_evidence_is_200_and_not_an_error() -> None:
    response = client.post("/api/solve", json=load_fixture("inconsistent")["request"])
    assert response.status_code == 200
    assert response.json()["status"] == "INCONSISTENT"


def test_explain_recomputes_the_solve_and_stays_grounded() -> None:
    """The Dev A / Dev B seam, with no narrator and no model configured."""
    response = client.post("/api/explain", json=load_fixture("exact")["request"])

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "template"
    assert body["claims"]
    text = " ".join(claim["text"] for claim in body["claims"]).lower()
    assert "projector" in text and "north" in text
    for claim in body["claims"]:
        assert isinstance(claim["evidenceIds"], list)
