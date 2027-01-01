"""Explanation pipeline: template by default, validated only on a clean selection."""

from __future__ import annotations

import pytest

from app.services.explain_service import explain_snapshot
from app.services.templates import render_template
from app.services.validator import Candidate
from tests.conftest import load_fixture


class SelectingNarrator:
    name = "test"

    def __init__(self, candidates):
        self.candidates = candidates

    def select(self, catalog):
        return self.candidates


class ExplodingNarrator:
    name = "test-exploding"

    def select(self, catalog):
        raise RuntimeError("provider unavailable")


def test_default_is_the_complete_template(fixture_case) -> None:
    name, case = fixture_case
    explanation = explain_snapshot(case["request"], case["response"])
    assert explanation.mode == "template"
    assert explanation.rejected == ()
    assert explanation.claims
    assert [claim.text for claim in explanation.claims] == [
        claim.text for claim in render_template(case["request"], case["response"])
    ]


def test_a_clean_selection_is_validated_and_ordered() -> None:
    case = load_fixture("exact")
    explanation = explain_snapshot(
        case["request"],
        case["response"],
        SelectingNarrator([Candidate("counts"), Candidate("verdict")]),
    )
    assert explanation.mode == "validated"
    assert len(explanation.claims) == 2
    # Order comes from the model, wording comes from the catalog.
    assert "feasible scenario" in explanation.claims[0].text


def test_a_failing_narrator_falls_back_without_raising() -> None:
    case = load_fixture("ambiguous")
    explanation = explain_snapshot(
        case["request"], case["response"], ExplodingNarrator()
    )
    assert explanation.mode == "template"
    assert explanation.claims


def test_an_unsupported_citation_falls_back_with_reasons() -> None:
    case = load_fixture("blurred")
    explanation = explain_snapshot(
        case["request"],
        case["response"],
        SelectingNarrator([Candidate("verdict", ("E99",))]),
    )
    assert explanation.mode == "template"
    assert explanation.rejected
    assert "E99" in explanation.rejected[0]


@pytest.mark.parametrize(
    ("name", "expected_fragment"),
    [
        ("ambiguous", "could each be in the north van"),
        ("witness", "could each be in the north van"),
        ("five", "could each be in the north van"),
        ("blurred", "delivers the projector to north"),
        ("exact", "delivers the projector to north"),
        ("inconsistent", "No enumerated offset"),
        ("venue2", "never the required projector"),
    ],
)
def test_template_verdict_copy_matches_the_fixture(name: str, expected_fragment: str) -> None:
    case = load_fixture(name)
    claims = render_template(case["request"], case["response"])
    verdict = claims[0].text
    assert expected_fragment in verdict


def test_template_cites_only_real_evidence(fixture_case) -> None:
    from app.services.claims import all_evidence_ids

    name, case = fixture_case
    allowed = all_evidence_ids(case["request"])
    for claim in render_template(case["request"], case["response"]):
        assert set(claim.evidence_ids) <= allowed
