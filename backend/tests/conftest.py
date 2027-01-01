import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers import explain, extract


@pytest.fixture()
def client() -> TestClient:
    app = FastAPI()
    app.include_router(extract.router)
    app.include_router(explain.router)
    return TestClient(app)
