"""The two halves are deployed separately, so the browser crosses an origin.

These tests hold the contract that makes that work: the API answers the
preflight for a named frontend and refuses an unnamed one, and an unset value
falls back to the local dev origins rather than to "allow everything".
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import LOCAL_ORIGINS, _cors_origins, create_app

FRONTEND = "https://tracerai-frontend.example"

ENV_VARS = ("TRACER_CORS_ORIGINS", "TRACER_FRONTEND_URL")


@pytest.fixture()
def origins(monkeypatch: pytest.MonkeyPatch):
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    yield monkeypatch


def test_unset_falls_back_to_local_dev_and_not_to_star(origins) -> None:
    assert _cors_origins() == list(LOCAL_ORIGINS)
    assert "*" not in _cors_origins()


def test_a_named_frontend_is_allowed_and_an_unnamed_one_is_not(origins) -> None:
    origins.setenv("TRACER_CORS_ORIGINS", FRONTEND)
    client = TestClient(create_app())

    allowed = client.options(
        "/api/solve",
        headers={
            "Origin": FRONTEND,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == FRONTEND

    refused = client.options(
        "/api/solve",
        headers={
            "Origin": "https://somebody-else.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert refused.headers.get("access-control-allow-origin") is None


def test_several_hosts_and_trailing_slashes_are_tolerated(origins) -> None:
    origins.setenv(
        "TRACER_CORS_ORIGINS", f"{FRONTEND}/, https://staging.example , ",
    )
    assert _cors_origins() == [FRONTEND, "https://staging.example"]


def test_the_old_single_host_name_still_works(origins) -> None:
    origins.setenv("TRACER_FRONTEND_URL", f"{FRONTEND}/")
    assert _cors_origins() == [FRONTEND]


def test_a_real_answer_carries_the_origin_header(origins) -> None:
    """The browser needs the header on the response, not only on the preflight."""
    origins.setenv("TRACER_CORS_ORIGINS", FRONTEND)
    client = TestClient(create_app())

    response = client.get("/api/extract/provider", headers={"Origin": FRONTEND})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == FRONTEND
