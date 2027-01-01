import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.schemas.explanation import ExplainRequest

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
FIXTURE_FILES = sorted(FIXTURES_DIR.glob("*.json"))


def _multipart(manifest: object, file_count: int = 4):
    files = [
        ("files", (f"frame-{index}.png", b"\x89PNG\r\n\x1a\n", "image/png"))
        for index in range(file_count)
    ]
    data = {"manifest": manifest if isinstance(manifest, str) else json.dumps(manifest)}
    return files, data


def test_openapi_exposes_all_three_routes(client: TestClient) -> None:
    schema = client.get("/openapi.json").json()
    assert "/api/extract" in schema["paths"]
    assert "/api/solve" in schema["paths"]
    assert "/api/explain" in schema["paths"]
    assert "ExtractionResponse" in schema["components"]["schemas"]
    assert "ExplanationResponse" in schema["components"]["schemas"]
    assert "SolveResponse" in schema["components"]["schemas"]
    extract_body = schema["paths"]["/api/extract"]["post"]["requestBody"]["content"]
    assert "multipart/form-data" in extract_body
    explain_body = schema["paths"]["/api/explain"]["post"]["requestBody"]["content"]["application/json"]
    assert explain_body["schema"]["$ref"].endswith("/ExplainRequest")
    solve_body = schema["paths"]["/api/solve"]["post"]["requestBody"]["content"]["application/json"]
    assert solve_body["schema"]["$ref"].endswith("/SolveRequest")
    solve_response = schema["paths"]["/api/solve"]["post"]["responses"]["200"]["content"]["application/json"]
    assert solve_response["schema"]["$ref"].endswith("/SolveResponse")


def test_extract_returns_503_when_adapter_unavailable(client: TestClient) -> None:
    manifest = [
        {"id": "E01", "role": "desk"},
        {"id": "E02", "role": "desk"},
        {"id": "E03", "role": "dock"},
        {"id": "E04", "role": "dock"},
    ]
    files, data = _multipart(manifest)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 503
    assert "manual" in response.json()["detail"].lower()


def test_extract_accepts_flash_roles_and_optional_witness(client: TestClient) -> None:
    manifest = [
        {"id": "E01", "role": "desk"},
        {"id": "E02", "role": "desk"},
        {"id": "E03", "role": "dock"},
        {"id": "E04", "role": "dock"},
        {"id": "E08", "role": "flashA"},
        {"id": "E09", "role": "flashB"},
    ]
    files, data = _multipart(manifest, file_count=6)
    data["witness"] = "I think the stripes went north."
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 503


@pytest.mark.parametrize(
    "manifest",
    [
        "not-json",
        {"id": "E01", "role": "desk"},
        [{"id": "E01", "role": "unknown"}],
    ],
)
def test_extract_rejects_malformed_manifest(client: TestClient, manifest: object) -> None:
    files, data = _multipart(manifest)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 422


def test_extract_rejects_manifest_count_mismatch(client: TestClient) -> None:
    files, data = _multipart([{"id": "E01", "role": "desk"}], file_count=4)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 422


def test_extract_rejects_duplicate_manifest_ids(client: TestClient) -> None:
    manifest = [
        {"id": "E01", "role": "desk"},
        {"id": "E01", "role": "desk"},
        {"id": "E03", "role": "dock"},
        {"id": "E04", "role": "dock"},
    ]
    files, data = _multipart(manifest)
    response = client.post("/api/extract", files=files, data=data)
    assert response.status_code == 422


@pytest.mark.parametrize("fixture_path", FIXTURE_FILES, ids=lambda path: path.stem)
def test_explain_schema_accepts_every_fixture_snapshot(fixture_path: Path) -> None:
    request = json.loads(fixture_path.read_text())["request"]
    ExplainRequest.model_validate(request)


def test_explain_returns_template_for_valid_snapshot(client: TestClient) -> None:
    request = json.loads((FIXTURES_DIR / "ambiguous.json").read_text())["request"]
    response = client.post("/api/explain", json=request)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "template"
    assert payload["claims"]
    for claim in payload["claims"]:
        assert claim["text"]
        assert claim["evidenceIds"]


def test_explain_rejects_malformed_snapshot(client: TestClient) -> None:
    response = client.post("/api/explain", json={})
    assert response.status_code == 422
