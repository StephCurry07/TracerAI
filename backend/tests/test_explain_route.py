"""``/api/explain`` with Dev A's solver injected, exactly as the shared app will."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

from app.routers import explain as explain_module
from app.services.narrator import NullNarrator
from app.services.validator import Candidate
from tests.conftest import load_fixture


class FixedSolver:
    def __init__(self, response):
        self.response = response
        self.calls = 0

    def __call__(self, payload):
        self.calls += 1
        return self.response


class BrokenSolver:
    def __call__(self, payload):
        raise ValidationError.from_exception_data(
            "SolveRequest",
            [
                {
                    "type": "missing",
                    "loc": ("departures",),
                    "input": None,
                }
            ],
        )


class SelectingNarrator:
    name = "test"

    def select(self, catalog):
        return [Candidate("verdict"), Candidate("next_observation")]


def build_client(solver, narrator=None) -> TestClient:
    app = FastAPI()
    app.include_router(explain_module.router)

    def override_solver():
        return solver

    def override_narrator():
        return narrator if narrator is not None else NullNarrator()

    app.dependency_overrides[explain_module.get_solver] = override_solver
    app.dependency_overrides[explain_module.get_narrator] = override_narrator
    return TestClient(app)


@pytest.mark.parametrize(
    "name", ["ambiguous", "witness", "five", "blurred", "exact", "inconsistent", "venue2"]
)
def test_template_response_for_every_fixture(name: str) -> None:
    case = load_fixture(name)
    solver = FixedSolver(case["response"])
    client = build_client(solver)

    response = client.post("/api/explain", json=case["request"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert solver.calls == 1
    assert body["mode"] == "template"
    assert body["claims"]
    for claim in body["claims"]:
        assert set(claim) == {"text", "evidenceIds"}
        assert claim["text"].strip()


def test_validated_mode_uses_the_catalog_wording() -> None:
    case = load_fixture("exact")
    client = build_client(FixedSolver(case["response"]), SelectingNarrator())

    body = client.post("/api/explain", json=case["request"]).json()
    assert body["mode"] == "validated"
    assert [claim["text"].split()[0] for claim in body["claims"]][0] == "Every"
    assert "No further evidence is needed for identity." in body["claims"][1]["text"]


def test_malformed_snapshot_keeps_the_standard_422_shape() -> None:
    client = build_client(BrokenSolver())
    response = client.post("/api/explain", json={"departures": []})
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], list)


def test_an_exact_flash_is_described_with_its_own_numbers() -> None:
    case = load_fixture("exact")
    client = build_client(FixedSolver(case["response"]))
    claims = client.post("/api/explain", json=case["request"]).json()["claims"]
    joined = " ".join(claim["text"] for claim in claims)
    assert "6 s" in joined and "5 s" in joined
    assert "+7 s" in joined
