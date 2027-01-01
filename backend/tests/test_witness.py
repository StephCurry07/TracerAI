"""Testimony parsing: conservative, verbatim, and venue-agnostic."""

from __future__ import annotations

from app.services.witness import parse_witness

VENUE_ONE_MARKINGS = ("circle", "stripes")
VENUE_ONE_DESTINATIONS = ("north", "south")


def test_reads_the_demo_sentence() -> None:
    parsed = parse_witness(
        "I think the stripes went north.",
        evidence_id="E07",
        markings=VENUE_ONE_MARKINGS,
        destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking == "stripes"
    assert parsed.destination == "north"
    assert parsed.resolved is True
    # The original sentence is always preserved for the operator.
    assert parsed.text == "I think the stripes went north."
    assert parsed.id == "E07"


def test_unresolved_reference_keeps_the_sentence() -> None:
    parsed = parse_witness(
        "Someone carried a case out, I did not see which.",
        evidence_id="E07",
        markings=VENUE_ONE_MARKINGS,
        destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking is None
    assert parsed.destination is None
    assert parsed.resolved is False


def test_two_markings_are_not_guessed() -> None:
    parsed = parse_witness(
        "The circle or the stripes went north.",
        evidence_id="E07",
        markings=VENUE_ONE_MARKINGS,
        destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking is None
    assert parsed.destination == "north"


def test_case_and_plural_tolerance() -> None:
    parsed = parse_witness(
        "STRIPE case, NORTH door.",
        evidence_id="E07",
        markings=VENUE_ONE_MARKINGS,
        destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking == "stripes"
    assert parsed.destination == "north"


def test_second_venue_vocabulary_needs_no_code_change() -> None:
    parsed = parse_witness(
        "Pretty sure the star case went east.",
        evidence_id="E07",
        markings=("star", "triangle"),
        destinations=("east", "west"),
    )
    assert parsed.marking == "star"
    assert parsed.destination == "east"


def test_unknown_words_stay_unresolved() -> None:
    parsed = parse_witness(
        "The dotted case went north.",
        evidence_id="E07",
        markings=VENUE_ONE_MARKINGS,
        destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking is None
    assert parsed.destination == "north"


def test_record_matches_the_shared_witness_shape() -> None:
    parsed = parse_witness(
        "stripes went north",
        evidence_id="E07",
        markings=VENUE_ONE_MARKINGS,
        destinations=VENUE_ONE_DESTINATIONS,
    )
    assert set(parsed.as_record()) == {"id", "text", "marking", "destination"}
