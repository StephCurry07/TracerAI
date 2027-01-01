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

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"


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
