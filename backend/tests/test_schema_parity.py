import json
from pathlib import Path

from app.models import SolveRequest, SolveResult
from app.schemas.extraction import ManifestEntry, Observation, WitnessExtraction

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
FIXTURE_FILES = sorted(FIXTURES_DIR.glob("*.json"))


def test_extraction_schema_field_names_match_contract() -> None:
    assert set(ManifestEntry.model_fields) == {"id", "role"}
    assert set(Observation.model_fields) == {
        "id",
        "role",
        "time",
        "marking",
        "destination",
        "needsReview",
        # Additive and optional: why a field is blank (readers disagreed, or the
        # cross-check could not run). Never carries a value.
        "reviewNote",
    }
    assert set(WitnessExtraction.model_fields) == {
        "id",
        "text",
        "marking",
        "destination",
    }


def test_witness_schema_matches_fixture_request_keys() -> None:
    for path in FIXTURE_FILES:
        witness = json.loads(path.read_text())["request"]["witness"]
        if witness is not None:
            assert set(WitnessExtraction.model_fields) == set(witness)


def test_solve_schema_keys_match_every_fixture_request_and_response() -> None:
    for path in FIXTURE_FILES:
        fixture = json.loads(path.read_text())
        assert set(SolveRequest.model_fields) == set(fixture["request"])
        assert set(SolveResult.model_fields) == set(fixture["response"])
        assert fixture["request"]["arrivals"]
        assert all(arrival["marking"] is None for arrival in fixture["request"]["arrivals"])
