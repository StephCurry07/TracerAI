"""Schema parity with the shared contract fixtures."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas.extraction import Manifest, ManifestEntry, Observation, WitnessObserved
from tests.conftest import FIXTURE_NAMES, load_fixture


@pytest.mark.parametrize("name", ["witness", "blurred", "exact", "five"])
def test_witness_schema_matches_the_fixture_keys(name: str) -> None:
    witness = load_fixture(name)["request"]["witness"]
    assert set(WitnessObserved.model_fields) == set(witness)
    WitnessObserved(**witness)  # parses without aliases


def test_observation_matches_the_architecture_keys() -> None:
    assert set(Observation.model_fields) == {
        "id",
        "role",
        "time",
        "marking",
        "destination",
        "needsReview",
    }


def test_manifest_parses_a_json_array() -> None:
    manifest = Manifest.model_validate(
        [
            {"id": "E01", "role": "desk"},
            {"id": "E02", "role": "desk"},
            {"id": "E03", "role": "dock"},
            {"id": "E04", "role": "dock"},
        ]
    )
    assert [entry.role for entry in manifest.root] == ["desk", "desk", "dock", "dock"]


def test_manifest_rejects_unknown_roles_and_extra_keys() -> None:
    with pytest.raises(ValidationError):
        ManifestEntry.model_validate({"id": "E01", "role": "witness"})
    with pytest.raises(ValidationError):
        ManifestEntry.model_validate({"id": "E01", "role": "desk", "time": "16:02:10"})


def test_every_fixture_target_references_its_records() -> None:
    for name in FIXTURE_NAMES:
        request = load_fixture(name)["request"]
        items = {departure["item"] for departure in request["departures"]}
        destinations = {arrival["destination"] for arrival in request["arrivals"]}
        assert request["target"]["requiredItem"] in items
        assert request["target"]["destination"] in destinations


def test_fixture_dock_markings_are_null() -> None:
    for name in FIXTURE_NAMES:
        for arrival in load_fixture(name)["request"]["arrivals"]:
            assert arrival["marking"] is None
