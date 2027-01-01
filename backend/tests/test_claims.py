"""Claim catalog: derived from the solver, grounded in the reviewed evidence."""

from __future__ import annotations

import pytest

from app.services.claims import all_evidence_ids, build_catalog, offsets_text
from tests.conftest import load_fixture

FORBIDDEN_WORDS = (
    "probability",
    "probable",
    "likely",
    "likelihood",
    "chance",
    "odds",
    "expected cost",
    "%",
)


def catalog_for(name: str):
    case = load_fixture(name)
    return case["request"], case["response"], build_catalog(case["request"], case["response"])


def test_every_fixture_produces_a_grounded_catalog(fixture_case) -> None:
    name, case = fixture_case
    request, result = case["request"], case["response"]
    catalog = build_catalog(request, result)
    allowed = all_evidence_ids(request)

    assert catalog, f"{name}: empty catalog"
    ids = [claim.id for claim in catalog]
    assert len(ids) == len(set(ids)), f"{name}: duplicate claim ids"
    assert {"verdict", "counts", "next_observation"} <= set(ids)

    for claim in catalog:
        assert claim.text.strip(), f"{name}:{claim.id} is blank"
        assert set(claim.evidence_ids) <= allowed, f"{name}:{claim.id} cites unknown evidence"
        lowered = claim.text.lower()
        for word in FORBIDDEN_WORDS:
            assert word not in lowered, f"{name}:{claim.id} uses '{word}'"


def test_ambiguous_verdict_and_next_observation() -> None:
    request, result, catalog = catalog_for("ambiguous")
    by_id = {claim.id: claim for claim in catalog}
    assert by_id["verdict"].text == (
        "Surviving scenarios disagree: the mixer or the projector could each be in the north van."
    )
    assert "+5 s" in by_id["offset_groups"].text
    assert "at least 6 s" in by_id["next_observation"].text
    assert "also remain possible" in by_id["next_observation"].text


def test_exact_flash_reports_the_surviving_travel_times() -> None:
    request, result, catalog = catalog_for("exact")
    by_id = {claim.id: claim for claim in catalog}
    assignment = by_id["assignment"].text
    assert "6 s" in assignment and "5 s" in assignment
    assert "7" in assignment
    assert by_id["next_observation"].text.startswith("No further evidence")


def test_inconsistent_never_recommends_a_recall() -> None:
    request, result, catalog = catalog_for("inconsistent")
    by_id = {claim.id: claim for claim in catalog}
    assert by_id["verdict"].text == "No enumerated offset and assignment fits every constraint."
    assert by_id["next_observation"].text.startswith("Check the recorded timestamps")
    assert "recall" not in " ".join(claim.text.lower() for claim in catalog)


def test_second_venue_speaks_about_its_own_items_and_destination() -> None:
    request, result, catalog = catalog_for("venue2")
    by_id = {claim.id: claim for claim in catalog}
    verdict = by_id["verdict"].text
    assert "east" in verdict
    assert "mixer" in verdict
    assert by_id["next_observation"].text.startswith("The required projector")


def test_witness_is_annotated_never_feasibility() -> None:
    request, result, catalog = catalog_for("witness")
    by_id = {claim.id: claim for claim in catalog}
    assert "witness" in by_id
    assert "never makes one feasible" in by_id["witness"].text
    assert by_id["counts"].text.startswith("4 feasible scenarios across 2")


def test_calibration_claim_only_when_it_excludes_something() -> None:
    _, _, ambiguous = catalog_for("ambiguous")
    assert "calibration" not in {claim.id for claim in ambiguous}

    _, _, blurred = catalog_for("blurred")
    calibration = next(claim for claim in blurred if claim.id == "calibration")
    assert "+5 s" in calibration.text and "excludes" in calibration.text


@pytest.mark.parametrize(
    ("offsets", "expected"),
    [
        ([5], "+5 s"),
        ([6, 7], "+6 s and +7 s"),
        ([5, 6, 7], "+5 s to +7 s"),
        ([5, 7], "+5 s and +7 s"),
        ([], "no offset"),
    ],
)
def test_offset_phrasing(offsets, expected) -> None:
    assert offsets_text(offsets) == expected


def test_catalog_accepts_model_objects_too() -> None:
    """Dev A's Pydantic models are accepted without importing them."""

    class Model:
        def __init__(self, payload):
            self._payload = payload

        def model_dump(self):
            return self._payload

    case = load_fixture("exact")
    catalog = build_catalog(Model(case["request"]), Model(case["response"]))
    assert {claim.id for claim in catalog} >= {"verdict", "assignment"}
