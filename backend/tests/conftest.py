"""Shared test fixtures for the Dev B suite.

The seven contract fixtures stay the single source of truth: they are read from
``/fixtures`` untouched, never copied or edited.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.cache.extraction_cache import FileExtractionCache
from app.config import EXTRACTION_VERSION
from app.dependencies import (
    get_explanation_adapter,
    get_extraction_cache,
    get_extraction_version,
    get_vision_adapter,
    get_witness_adapter,
)
from app.main import create_app

ROOT = Path(__file__).resolve().parents[2]
FIXTURES_DIR = ROOT / "fixtures"

FIXTURE_NAMES = (
    "ambiguous",
    "witness",
    "five",
    "blurred",
    "exact",
    "inconsistent",
    "venue2",
)

EXPECTED_STATUS = {
    "ambiguous": "INCONCLUSIVE",
    "witness": "INCONCLUSIVE",
    "five": "INCONCLUSIVE",
    "blurred": "VERIFIED",
    "exact": "VERIFIED",
    "inconsistent": "INCONSISTENT",
    "venue2": "MISROUTED",
}


def load_fixture(name: str) -> dict:
    path = FIXTURES_DIR / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.fixture(params=FIXTURE_NAMES, ids=FIXTURE_NAMES)
def fixture_case(request: pytest.FixtureRequest) -> tuple[str, dict]:
    name = request.param
    return name, load_fixture(name)


@pytest.fixture
def ambiguous_case() -> dict:
    return load_fixture("ambiguous")


@pytest.fixture()
def app(tmp_path: Path) -> FastAPI:
    application = create_app()
    cache = FileExtractionCache(tmp_path / "cache")
    application.dependency_overrides[get_extraction_cache] = lambda: cache
    application.dependency_overrides[get_extraction_version] = lambda: EXTRACTION_VERSION
    application.dependency_overrides[get_vision_adapter] = lambda: None
    application.dependency_overrides[get_witness_adapter] = lambda: None
    application.dependency_overrides[get_explanation_adapter] = lambda: None
    return application


@pytest.fixture()
def client(app: FastAPI) -> TestClient:
    return TestClient(app)
