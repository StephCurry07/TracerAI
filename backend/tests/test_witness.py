from app.adapters.witness import parse_witness_text

VENUE_ONE_MARKINGS = ("circle", "stripes")
VENUE_ONE_DESTINATIONS = ("north", "south")


def test_parse_witness_text_reads_the_demo_sentence() -> None:
    parsed = parse_witness_text(
        "I think the stripes went north.",
        known_markings=VENUE_ONE_MARKINGS,
        known_destinations=VENUE_ONE_DESTINATIONS,
        evidence_id="E07",
    )
    assert parsed.id == "E07"
    assert parsed.text == "I think the stripes went north."
    assert parsed.marking == "stripes"
    assert parsed.destination == "north"


def test_parse_witness_text_leaves_unresolved_references_null() -> None:
    text = "Someone carried a case out, I did not see which."
    parsed = parse_witness_text(
        text,
        known_markings=VENUE_ONE_MARKINGS,
        known_destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.text == text
    assert parsed.marking is None
    assert parsed.destination is None


def test_parse_witness_text_refuses_to_guess_between_two_markings() -> None:
    parsed = parse_witness_text(
        "The circle or the stripes went north.",
        known_markings=VENUE_ONE_MARKINGS,
        known_destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking is None
    assert parsed.destination == "north"


def test_parse_witness_text_tolerates_case_and_plural() -> None:
    parsed = parse_witness_text(
        "STRIPE case, NORTH door.",
        known_markings=VENUE_ONE_MARKINGS,
        known_destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking == "stripes"
    assert parsed.destination == "north"


def test_parse_witness_text_is_venue_agnostic() -> None:
    parsed = parse_witness_text(
        "Pretty sure the star case went east.",
        known_markings=("star", "triangle"),
        known_destinations=("east", "west"),
    )
    assert parsed.marking == "star"
    assert parsed.destination == "east"


def test_parse_witness_text_keeps_unknown_words_null() -> None:
    parsed = parse_witness_text(
        "The dotted case went north.",
        known_markings=VENUE_ONE_MARKINGS,
        known_destinations=VENUE_ONE_DESTINATIONS,
    )
    assert parsed.marking is None
    assert parsed.destination == "north"
