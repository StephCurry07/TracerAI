import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.adapters.llm_client import LLMUnavailable
from app.config import LLMSettings
from app.dependencies import get_explanation_adapter
from app.explanation.claim_catalog import build_claim_catalog
from app.explanation.llm_adapter import OpenAICompatibleExplanationAdapter
from app.explanation.templates import render_template_explanation
from app.explanation.validator import ClaimValidationError, validate_claims
from app.models import SolveRequest
from app.schemas.explanation import Claim
from app.solver import solve

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
FIXTURE_STEMS = sorted(path.stem for path in FIXTURES_DIR.glob("*.json"))


def _fixture(name: str) -> dict:
    return json.loads((FIXTURES_DIR / f"{name}.json").read_text())


def _evidence_ids(request: dict) -> set[str]:
    ids = {departure["id"] for departure in request["departures"]}
    ids.update(arrival["id"] for arrival in request["arrivals"])
    ids.add(request["travel"]["id"])
    ids.add(request["clock"]["id"])
    if request["calibration"] is not None:
        ids.add(request["calibration"]["id"])
    if request["witness"] is not None:
        ids.add(request["witness"]["id"])
    return ids


def _template_texts(name: str) -> list[str]:
    request = _fixture(name)["request"]
    snapshot = SolveRequest.model_validate(request)
    result = solve(snapshot)
    return [claim.text for claim in render_template_explanation(snapshot, result).claims]


@pytest.mark.parametrize("name", FIXTURE_STEMS)
def test_template_explanation_for_every_fixture(client: TestClient, name: str) -> None:
    fixture = _fixture(name)
    response = client.post("/api/explain", json=fixture["request"])
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "template"
    assert payload["claims"]
    valid_ids = _evidence_ids(fixture["request"])
    for claim in payload["claims"]:
        assert claim["text"]
        assert claim["evidenceIds"]
        assert set(claim["evidenceIds"]) <= valid_ids
        assert len(set(claim["evidenceIds"])) == len(claim["evidenceIds"])


def test_template_explanations_cover_decision_reasoning_and_citations() -> None:
    ambiguous = _template_texts("ambiguous")
    assert any("Either mixer or projector could be in the north van" in text for text in ambiguous)
    assert any("4 of 6 timing scenarios survive across 2 distinct assignments" in text for text in ambiguous)
    assert any("At +6 s and +7 s, every surviving route puts projector in the north van" in text for text in ambiguous)
    assert any("3 s at +6 s and 2 s at +7 s" in text and "below the 4 s minimum" in text for text in ambiguous)
    assert any("11 s (the inclusive maximum)" in text and "4 s (the inclusive minimum)" in text for text in ambiguous)
    assert any("circle (E01) to the projector case" in text for text in ambiguous)
    assert any("one-to-one assignment" in text for text in ambiguous)
    assert any("at least 6 s ahead" in text for text in ambiguous)

    witness = _template_texts("witness")
    assert any("witness statement links stripes to north" in text and "1 of 4" in text for text in witness)
    assert any("does not change feasibility" in text for text in witness)

    blurred = _template_texts("blurred")
    assert any("Projector confirmed in the north van. Do not recall." == text for text in blurred)
    assert any("Calibration narrows the allowed clock offsets to +6 s and +7 s" in text for text in blurred)
    assert any("6–7 s" in text and "5–6 s" in text for text in blurred)
    assert "No further evidence is needed for identity." in blurred

    exact = _template_texts("exact")
    assert any("The flash calibration on A at 16:03:00 and B at 16:03:07 fixes the offset at +7 s" in text for text in exact)
    assert any("At +7 s, north's recorded 16:02:23 becomes 16:02:16" in text for text in exact)
    assert any("2 s trip is below the 4 s minimum" in text for text in exact)
    assert any("E01 (circle, projector) to north (E03) in 6 s" in text for text in exact)
    assert "No further evidence is needed for identity." in exact

    five = _template_texts("five")
    assert any("No surviving offset settles the target: +5 s allows mixer or projector" in text for text in five)
    assert any("request direct evidence of a loaded case marking" in text for text in five)
    assert any("Calibration narrows the allowed clock offsets to +5 s" in text for text in five)

    inconsistent = _template_texts("inconsistent")
    assert any("No route fits the current evidence" in text for text in inconsistent)
    assert any("11–11 s travel bound rejects every candidate" in text for text in inconsistent)
    assert any("below the 11 s minimum" in text for text in inconsistent)

    venue2 = _template_texts("venue2")
    assert any("The east van has the mixer, not the required projector. Recall the east van." == text for text in venue2)
    assert any("star (E01) to the mixer case and triangle (E02) to the projector case" in text for text in venue2)
    assert any("triangle (E02) left at 12:10:54" in text and "2 s trip is below the 4 s minimum" in text for text in venue2)


@pytest.mark.parametrize("name", FIXTURE_STEMS)
def test_templates_never_use_probability_or_cost_language(name: str) -> None:
    joined = " ".join(_template_texts(name)).lower()
    for word in ("probability", "probable", "likely", "likelihood", "chance", "odds", "expected cost", "%"):
        assert word not in joined


def test_template_explanation_supports_incomplete_status() -> None:
    request = _fixture("ambiguous")["request"]
    snapshot = SolveRequest.model_validate(request)
    result = SimpleNamespace(
        status="INCOMPLETE",
        feasibleCount=0,
        assignmentCount=0,
        possibleItems=[],
        resolvingOffsets=[],
        scenarios=[],
    )
    explanation = render_template_explanation(snapshot, result)
    assert explanation.mode == "template"
    assert len(explanation.claims) == 1
    assert explanation.claims[0].text == "A required observation needs review before a decision can be made."
    assert explanation.claims[0].evidenceIds


class _FakeExplanationAdapter:
    def __init__(self, build_claims):
        self._build_claims = build_claims
        self.calls: list[dict] = []

    async def propose(self, snapshot, result, catalog):
        self.calls.append({"snapshot": snapshot, "result": result, "catalog": catalog})
        return self._build_claims(snapshot, result, catalog)


def test_validated_explanation_uses_selected_supported_claims(app: FastAPI, client: TestClient) -> None:
    request = _fixture("witness")["request"]

    def build_claims(snapshot, result, catalog):
        by_id = {claim.id: claim for claim in catalog}
        selected = [by_id["decision"], by_id["counts"], by_id["witness"]]
        return [Claim(text=claim.text, evidenceIds=list(claim.evidence_ids)) for claim in selected]

    fake = _FakeExplanationAdapter(build_claims)
    app.dependency_overrides[get_explanation_adapter] = lambda: fake
    response = client.post("/api/explain", json=request)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "validated"
    assert [claim["text"] for claim in payload["claims"]] == [
        claim.text for claim in build_claims(None, None, build_claim_catalog(
            SolveRequest.model_validate(request),
            solve(SolveRequest.model_validate(request)),
        ))
    ]
    assert payload["claims"][0]["evidenceIds"] == ["E01", "E02", "E03", "E04", "E05", "E06"]
    assert payload["claims"][2]["evidenceIds"] == ["E07"]
    assert fake.calls
    assert fake.calls[0]["result"].status == "INCONCLUSIVE"


def test_validated_explanation_can_cite_a_subset_of_allowed_evidence(app: FastAPI, client: TestClient) -> None:
    request = _fixture("ambiguous")["request"]

    def build_claims(snapshot, result, catalog):
        decision = catalog[0]
        return [Claim(text=decision.text, evidenceIds=["E03", "E05", "E06"])]

    app.dependency_overrides[get_explanation_adapter] = lambda: _FakeExplanationAdapter(build_claims)
    response = client.post("/api/explain", json=request)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "validated"
    assert len(payload["claims"]) == 1
    assert payload["claims"][0]["evidenceIds"] == ["E03", "E05", "E06"]


@pytest.mark.parametrize("mode", ["invented_id", "false_number", "unsupported_claim", "missing_decision", "empty"])
def test_invalid_model_claims_fall_back_to_template(
    app: FastAPI,
    client: TestClient,
    mode: str,
) -> None:
    request = _fixture("ambiguous")["request"]

    def build_claims(snapshot, result, catalog):
        decision = catalog[0]
        counts = catalog[1]
        if mode == "invented_id":
            return [Claim(text=decision.text, evidenceIds=["E99"])]
        if mode == "false_number":
            fake_counts = counts.text.replace("4 of 6", "9 of 6")
            return [
                Claim(text=decision.text, evidenceIds=list(decision.evidence_ids)),
                Claim(text=fake_counts, evidenceIds=["E05", "E06"]),
            ]
        if mode == "unsupported_claim":
            return [
                Claim(text=decision.text, evidenceIds=list(decision.evidence_ids)),
                Claim(text="The van certainly carries the projector.", evidenceIds=["E03"]),
            ]
        if mode == "missing_decision":
            return [Claim(text=counts.text, evidenceIds=list(counts.evidence_ids))]
        return []

    app.dependency_overrides[get_explanation_adapter] = lambda: _FakeExplanationAdapter(build_claims)
    response = client.post("/api/explain", json=request)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "template"
    assert len(payload["claims"]) == len(_template_texts("ambiguous"))
    serialized = json.dumps(payload)
    assert "E99" not in serialized
    assert "9 of 6" not in serialized
    assert "certainly carries" not in serialized


def test_adapter_failure_falls_back_to_template(app: FastAPI, client: TestClient) -> None:
    request = _fixture("exact")["request"]

    class _FailingAdapter:
        async def propose(self, snapshot, result, catalog):
            raise RuntimeError("model offline")

    app.dependency_overrides[get_explanation_adapter] = lambda: _FailingAdapter()
    response = client.post("/api/explain", json=request)
    assert response.status_code == 200
    payload = response.json()
    assert payload["mode"] == "template"
    assert any("16:03:00" in claim["text"] for claim in payload["claims"])


def test_explain_recomputes_from_snapshot(client: TestClient) -> None:
    request = _fixture("ambiguous")["request"]
    response = client.post("/api/explain", json=request)
    assert response.json()["mode"] == "template"
    assert any(
        "Either mixer or projector could be in the north van" in claim["text"]
        for claim in response.json()["claims"]
    )

    request = _fixture("blurred")["request"]
    response = client.post("/api/explain", json=request)
    assert any("Projector confirmed in the north van" in claim["text"] for claim in response.json()["claims"])


def test_validator_accepts_supported_claim_and_rejects_violations() -> None:
    request = _fixture("ambiguous")["request"]
    snapshot = SolveRequest.model_validate(request)
    result = solve(snapshot)
    catalog = build_claim_catalog(snapshot, result)
    decision = catalog[0]
    counts = catalog[1]
    inventory = next(claim for claim in catalog if claim.id == "inventory")

    validated = validate_claims(
        [Claim(text=f"  {decision.text}  ", evidenceIds=["E03", "E05"])],
        catalog,
        result,
    )
    assert validated == [Claim(text=decision.text, evidenceIds=["E03", "E05"])]

    with pytest.raises(ClaimValidationError):
        validate_claims([Claim(text=decision.text, evidenceIds=["E99"])], catalog, result)
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [Claim(text=counts.text.replace("4 of 6", "9 of 6"), evidenceIds=list(counts.evidence_ids))],
            catalog,
            result,
        )
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [Claim(text="An invented sentence.", evidenceIds=list(decision.evidence_ids))],
            catalog,
            result,
        )
    with pytest.raises(ClaimValidationError):
        validate_claims([], catalog, result)
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [
                Claim(text=decision.text, evidenceIds=list(decision.evidence_ids)),
                Claim(text=decision.text, evidenceIds=list(decision.evidence_ids)),
            ],
            catalog,
            result,
        )
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [Claim(text=counts.text, evidenceIds=list(counts.evidence_ids))],
            catalog,
            result,
        )
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [Claim(text=decision.text, evidenceIds=list(decision.evidence_ids) + ["E99"])],
            catalog,
            result,
        )
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [Claim(text=inventory.text, evidenceIds=["E03"])],
            catalog,
            result,
        )
    with pytest.raises(ClaimValidationError):
        validate_claims(
            [Claim(text=decision.text, evidenceIds=[])],
            catalog,
            result,
        )


def _mock_transport(content: str, status_code: int = 200) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        if status_code != 200:
            return httpx.Response(status_code, json={"error": "provider failure"})
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": content}}]},
        )

    return httpx.MockTransport(handler)


def test_openai_explanation_adapter_maps_catalog_selection() -> None:
    request = _fixture("ambiguous")["request"]
    snapshot = SolveRequest.model_validate(request)
    result = solve(snapshot)
    catalog = build_claim_catalog(snapshot, result)
    captured: dict = {}

    def handler(http_request: httpx.Request) -> httpx.Response:
        captured["url"] = str(http_request.url)
        captured["headers"] = dict(http_request.headers)
        captured["payload"] = json.loads(http_request.content)
        content = json.dumps(
            {
                "claims": [
                    {"claimId": "decision", "evidenceIds": ["E03", "E05"]},
                    {"claimId": "counts", "evidenceIds": ["E05", "E06"]},
                ]
            }
        )
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    settings = LLMSettings(api_key="test-key", model="test-model", base_url="https://example.test/v1")
    adapter = OpenAICompatibleExplanationAdapter(settings, transport=httpx.MockTransport(handler))
    proposed = asyncio.run(adapter.propose(snapshot, result, catalog))
    assert [claim.text for claim in proposed] == [catalog[0].text, catalog[1].text]
    assert proposed[0].evidenceIds == ["E03", "E05"]
    assert validate_claims(proposed, catalog, result) == proposed
    assert captured["url"] == "https://example.test/v1/chat/completions"
    assert captured["headers"]["authorization"] == "Bearer test-key"
    assert captured["payload"]["model"] == "test-model"
    assert captured["payload"]["temperature"] == 0
    user_payload = json.loads(captured["payload"]["messages"][1]["content"])
    assert user_payload["status"] == "INCONCLUSIVE"
    assert {item["claimId"] for item in user_payload["claims"]} == {claim.id for claim in catalog}


def test_openai_explanation_adapter_rejects_unknown_claim_id() -> None:
    request = _fixture("ambiguous")["request"]
    snapshot = SolveRequest.model_validate(request)
    result = solve(snapshot)
    catalog = build_claim_catalog(snapshot, result)
    content = json.dumps({"claims": [{"claimId": "invented-claim", "evidenceIds": ["E05"]}]})
    settings = LLMSettings(api_key="test-key", model="test-model")
    adapter = OpenAICompatibleExplanationAdapter(
        settings,
        transport=_mock_transport(content),
    )
    with pytest.raises(ValueError):
        asyncio.run(adapter.propose(snapshot, result, catalog))


def test_openai_explanation_adapter_surfaces_transport_and_json_errors() -> None:
    request = _fixture("ambiguous")["request"]
    snapshot = SolveRequest.model_validate(request)
    result = solve(snapshot)
    catalog = build_claim_catalog(snapshot, result)
    settings = LLMSettings(api_key="secret-key", model="test-model")

    adapter = OpenAICompatibleExplanationAdapter(settings, transport=_mock_transport("not json"))
    with pytest.raises(LLMUnavailable) as exc_info:
        asyncio.run(adapter.propose(snapshot, result, catalog))
    assert "secret-key" not in str(exc_info.value)

    adapter = OpenAICompatibleExplanationAdapter(
        settings,
        transport=_mock_transport("", status_code=500),
    )
    with pytest.raises(LLMUnavailable):
        asyncio.run(adapter.propose(snapshot, result, catalog))
