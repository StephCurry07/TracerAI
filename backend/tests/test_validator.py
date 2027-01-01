"""Claim validator: unsupported prose never reaches the screen."""

from __future__ import annotations

from app.services.claims import all_evidence_ids, build_catalog
from app.services.validator import Candidate, validate_selection
from tests.conftest import load_fixture

CASE = load_fixture("blurred")
REQUEST = CASE["request"]
RESULT = CASE["response"]
CATALOG = build_catalog(REQUEST, RESULT)
ALLOWED = all_evidence_ids(REQUEST)


def verdict_claim():
    return next(claim for claim in CATALOG if claim.id == "verdict")


def test_a_supported_selection_is_validated() -> None:
    claim = verdict_claim()
    outcome = validate_selection(
        [Candidate("verdict", evidence_ids=claim.evidence_ids), Candidate("counts")],
        CATALOG,
        ALLOWED,
    )
    assert outcome.mode == "validated"
    assert [item.id for item in outcome.claims] == ["verdict", "counts"]
    assert outcome.rejected == ()


def test_model_order_is_preserved() -> None:
    outcome = validate_selection(
        [Candidate("counts"), Candidate("verdict")], CATALOG, ALLOWED
    )
    assert outcome.mode == "validated"
    assert [item.id for item in outcome.claims] == ["counts", "verdict"]


def test_invented_evidence_id_falls_back_to_template() -> None:
    outcome = validate_selection([Candidate("verdict", ("E99",))], CATALOG, ALLOWED)
    assert outcome.mode == "template"
    assert outcome.claims == ()
    assert "E99" in outcome.rejected[0]


def test_existing_but_unsupporting_evidence_id_falls_back() -> None:
    """A real id is not enough: it must be one the claim may cite."""
    request_id = REQUEST["clock"]["id"]
    claim = verdict_claim()
    assert request_id in ALLOWED
    assert request_id not in claim.evidence_ids

    outcome = validate_selection([Candidate("verdict", (request_id,))], CATALOG, ALLOWED)
    assert outcome.mode == "template"


def test_false_number_with_a_valid_id_falls_back() -> None:
    claim = verdict_claim()
    outcome = validate_selection(
        [Candidate("verdict", claim.evidence_ids, text="The projector took 2 s.")],
        CATALOG,
        ALLOWED,
    )
    assert outcome.mode == "template"
    assert any("unsupported value" in reason for reason in outcome.rejected)


def test_rewritten_prose_is_never_rendered() -> None:
    """The approved sentence is what gets rendered, not the model's wording."""
    claim = verdict_claim()
    outcome = validate_selection(
        [Candidate("verdict", claim.evidence_ids, text=claim.text + " Recall the van.")],
        CATALOG,
        ALLOWED,
    )
    assert outcome.mode == "validated"
    assert outcome.claims[0].text == claim.text


def test_unknown_claim_falls_back() -> None:
    outcome = validate_selection([Candidate("made_up")], CATALOG, ALLOWED)
    assert outcome.mode == "template"
    assert "unknown claim" in outcome.rejected[0]


def test_empty_selection_is_not_a_validation() -> None:
    outcome = validate_selection([], CATALOG, ALLOWED)
    assert outcome.mode == "template"
    assert outcome.claims == ()


def test_partial_approval_is_refused() -> None:
    """One bad claim discards the whole selection: no mixed prose on screen."""
    claim = verdict_claim()
    outcome = validate_selection(
        [Candidate("verdict", claim.evidence_ids), Candidate("counts", ("E99",))],
        CATALOG,
        ALLOWED,
    )
    assert outcome.mode == "template"
    assert outcome.claims == ()


def test_repeated_claim_is_refused() -> None:
    outcome = validate_selection(
        [Candidate("counts"), Candidate("counts")], CATALOG, ALLOWED
    )
    assert outcome.mode == "template"
    assert any("repeated" in reason for reason in outcome.rejected)
