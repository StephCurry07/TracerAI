"""Claim catalog (Dev B).

The only sentences the product may show. Each claim is derived from the
solver's answer plus the reviewed request, carries the evidence ids that may
support it, and is the input a language model is allowed to *select and order*
— never to rewrite.

``app/services/templates.py`` renders the fixed fallback from this catalog and
``app/services/validator.py`` checks a model selection against it.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
import re
from typing import Any

#: Tokens the validator can check: evidence ids and numbers.
_TOKENS = re.compile(r"[A-Z]\d{1,3}|\d+")


def _as_map(value: Any) -> dict[str, Any]:
    if isinstance(value, Mapping):
        return dict(value)
    dump = getattr(value, "model_dump", None)
    if callable(dump):
        return dict(dump())
    return dict(vars(value))


def tokens(text: str) -> frozenset[str]:
    """Evidence ids and numbers appearing in a sentence."""
    return frozenset(_TOKENS.findall(text))


@dataclass(frozen=True, slots=True)
class Claim:
    """One approved sentence plus the evidence it may cite."""

    id: str
    text: str
    evidence_ids: tuple[str, ...]

    @property
    def numbers(self) -> frozenset[str]:
        return tokens(self.text)


def all_evidence_ids(request: Mapping[str, Any] | Any) -> frozenset[str]:
    """Every evidence id present in a reviewed snapshot."""
    req = _as_map(request)
    ids: set[str] = set()
    for departure in req.get("departures") or []:
        ids.add(departure["id"])
    for arrival in req.get("arrivals") or []:
        ids.add(arrival["id"])
    ids.add(req["travel"]["id"])
    ids.add(req["clock"]["id"])
    if req.get("calibration"):
        ids.add(req["calibration"]["id"])
    if req.get("witness"):
        ids.add(req["witness"]["id"])
    return frozenset(ids)


def _or_list(items: Sequence[str]) -> str:
    named = [f"the {item}" for item in items]
    if not named:
        return "nothing"
    if len(named) == 1:
        return named[0]
    if len(named) == 2:
        return f"{named[0]} or {named[1]}"
    return f"{', '.join(named[:-1])} or {named[-1]}"


def _offset(value: int) -> str:
    return f"{value:+d} s"


def _plural(count: int, singular: str, plural: str | None = None) -> str:
    if count == 1:
        return singular
    return plural if plural is not None else f"{singular}s"


def offsets_text(offsets: Sequence[int]) -> str:
    """[5] -> "+5 s"; [6, 7] -> "+6 s and +7 s"; [5, 6, 7] -> "+5 s to +7 s"."""
    ordered = sorted(offsets)
    if not ordered:
        return "no offset"
    contiguous = all(
        value == ordered[0] + index for index, value in enumerate(ordered)
    )
    if contiguous and len(ordered) > 2:
        return f"{_offset(ordered[0])} to {_offset(ordered[-1])}"
    if len(ordered) == 1:
        return _offset(ordered[0])
    if len(ordered) == 2:
        return f"{_offset(ordered[0])} and {_offset(ordered[1])}"
    return (
        f"{', '.join(_offset(value) for value in ordered[:-1])} and "
        f"{_offset(ordered[-1])}"
    )


def _feasible(result: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        scenario
        for scenario in result.get("scenarios") or []
        if not scenario.get("violations")
    ]


def _feasible_offsets(result: dict[str, Any]) -> list[int]:
    return sorted({scenario["offset"] for scenario in _feasible(result)})


def _departures(request: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {departure["id"]: departure for departure in request["departures"]}


def _arrivals(request: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {arrival["id"]: arrival for arrival in request["arrivals"]}


def _item_at_destination(
    request: dict[str, Any], scenario: Mapping[str, Any]
) -> str | None:
    """Inventory item that would sit in the target destination, if a leg ends there."""
    destination = request["target"]["destination"]
    arrivals = _arrivals(request)
    departures = _departures(request)
    for leg in scenario["legs"]:
        arrival = arrivals.get(leg["arrivalId"])
        if arrival is None or arrival["destination"] != destination:
            continue
        departure = departures.get(leg["departureId"])
        if departure is not None:
            return departure.get("item")
    return None


def _items_at_offsets(
    request: dict[str, Any], result: dict[str, Any], offsets: Sequence[int]
) -> list[str]:
    wanted = set(offsets)
    items: set[str] = set()
    for scenario in _feasible(result):
        if scenario["offset"] not in wanted:
            continue
        item = _item_at_destination(request, scenario)
        if item:
            items.add(item)
    return sorted(items)


def _groups_by_item(
    request: dict[str, Any], result: dict[str, Any]
) -> list[tuple[list[int], list[str]]]:
    """Group feasible offsets by the set of items that could reach the target."""
    by_signature: dict[tuple[str, ...], list[int]] = {}
    for scenario in _feasible(result):
        item = _item_at_destination(request, scenario)
        signature = (item,) if item else ()
        offsets = by_signature.setdefault(signature, [])
        if scenario["offset"] not in offsets:
            offsets.append(scenario["offset"])
    groups = [
        (sorted(offsets), [signature] if signature else [])
        for signature, offsets in by_signature.items()
    ]
    return sorted(groups, key=lambda group: group[0][0])


def _departure_id_for_item(request: dict[str, Any], item: str) -> str | None:
    for departure in request["departures"]:
        if departure.get("item") == item:
            return departure["id"]
    return None


def build_catalog(
    request: Mapping[str, Any] | Any, result: Mapping[str, Any] | Any
) -> list[Claim]:
    """Every claim the operator or the model may use, in template order."""
    req = _as_map(request)
    res = _as_map(result)
    destination = req["target"]["destination"]
    required = req["target"]["requiredItem"]
    status = res["status"]
    possible = list(res.get("possibleItems") or [])
    feasible = _feasible(res)
    offsets = _feasible_offsets(res)
    travel_id = req["travel"]["id"]
    clock_id = req["clock"]["id"]
    claims: list[Claim] = []

    item_departures = [
        departure_id
        for item in possible
        if (departure_id := _departure_id_for_item(req, item)) is not None
    ]

    # ------------------------------------------------------------- verdict
    if status == "VERIFIED":
        verdict = (
            f"Every surviving scenario delivers {_or_list(possible)} to {destination}."
        )
    elif status == "MISROUTED":
        verdict = (
            f"Every surviving scenario delivers {_or_list(possible)} to "
            f"{destination}, never the required {required}."
        )
    elif status == "INCONCLUSIVE":
        verdict = (
            f"Surviving scenarios disagree: {_or_list(possible)} could each be "
            f"in the {destination} van."
        )
    else:
        verdict = "No enumerated offset and assignment fits every constraint."
    claims.append(
        Claim(
            id="verdict",
            text=verdict,
            evidence_ids=tuple([*sorted(item_departures), travel_id]),
        )
    )

    # -------------------------------------------------------------- counts
    feasible_count = res.get("feasibleCount", len(feasible))
    assignment_count = res.get("assignmentCount", 0)
    enumerated = len(res.get("scenarios") or [])
    claims.append(
        Claim(
            id="counts",
            text=(
                f"{feasible_count} feasible "
                f"{_plural(feasible_count, 'scenario')} across {assignment_count} "
                f"distinct {_plural(assignment_count, 'assignment')}, from "
                f"{enumerated} enumerated."
            ),
            evidence_ids=(clock_id, travel_id),
        )
    )

    # --------------------------------------------------------- calibration
    calibration = req.get("calibration")
    if calibration:
        base = set(req["clock"]["offsets"])
        kept = set(calibration["offsets"])
        excluded = sorted(base - kept)
        if excluded:
            claims.append(
                Claim(
                    id="calibration",
                    text=(
                        f"The calibration keeps {offsets_text(sorted(kept))} and "
                        f"excludes {offsets_text(excluded)} from the base range."
                    ),
                    evidence_ids=(calibration["id"], clock_id),
                )
            )

    # -------------------------------------------------------- offset groups
    groups = _groups_by_item(req, res)
    if groups:
        if len(groups) == 1:
            group_offsets, group_items = groups[0]
            text = (
                f"At every surviving offset ({offsets_text(group_offsets)}) "
                f"{_or_list(group_items)} can reach {destination}."
            )
        else:
            parts = [
                f"{_or_list(group_items)} can reach {destination} at {offsets_text(group_offsets)}"
                for group_offsets, group_items in groups
            ]
            joined = "; ".join(parts)
            text = f"{joined[:1].upper()}{joined[1:]}."
        evidence: list[str] = []
        for scenario in feasible:
            for leg in scenario["legs"]:
                evidence.extend([leg["departureId"], leg["arrivalId"]])
        evidence.extend([travel_id, clock_id])
        claims.append(
            Claim(
                id="offset_groups",
                text=text,
                evidence_ids=tuple(dict.fromkeys(evidence)),
            )
        )

    # ----------------------------------------------------------- assignment
    signatures = {
        tuple(
            sorted((leg["departureId"], leg["arrivalId"]) for leg in scenario["legs"])
        )
        for scenario in feasible
    }
    if len(signatures) == 1 and len(offsets) == 1:
        scenario = feasible[0]
        legs = ", ".join(
            f"{leg['departureId']}→{leg['arrivalId']} in {leg['seconds']} s"
            for leg in scenario["legs"]
        )
        claims.append(
            Claim(
                id="assignment",
                text=f"One assignment survives at {offsets_text(offsets)}: {legs}.",
                evidence_ids=tuple(
                    dict.fromkeys(
                        [
                            *(leg["departureId"] for leg in scenario["legs"]),
                            *(leg["arrivalId"] for leg in scenario["legs"]),
                            travel_id,
                        ]
                    )
                ),
            )
        )

    # ------------------------------------------------------------ rejection
    rejected = sorted(
        (
            scenario
            for scenario in res.get("scenarios") or []
            if any(violation != "CALIBRATION" for violation in scenario["violations"])
        ),
        key=lambda scenario: (scenario["offset"], scenario["legs"][0]["departureId"]),
    )
    if rejected:
        scenario = rejected[0]
        bound = next(
            violation
            for violation in scenario["violations"]
            if violation != "CALIBRATION"
        )
        kind, _, departure_id = bound.partition(":")
        leg = next(
            (
                candidate
                for candidate in scenario["legs"]
                if candidate["departureId"] == departure_id
            ),
            None,
        )
        if leg is not None:
            limit = req["travel"]["min"] if kind == "MIN" else req["travel"]["max"]
            word = "below the" if kind == "MIN" else "above the"
            noun = "minimum" if kind == "MIN" else "maximum"
            extra = (
                " The offset is also excluded by the calibration."
                if "CALIBRATION" in scenario["violations"]
                else ""
            )
            claims.append(
                Claim(
                    id="rejection",
                    text=(
                        f"At {_offset(scenario['offset'])} the {departure_id} trip "
                        f"takes {leg['seconds']} s, {word} {limit} s {noun}.{extra}"
                    ),
                    evidence_ids=(departure_id, travel_id),
                )
            )

    # -------------------------------------------------------------- witness
    witness = req.get("witness")
    if witness:
        if witness.get("marking") and witness.get("destination"):
            matching = [
                scenario
                for scenario in feasible
                if scenario.get("witnessMatch") is True
            ]
            if matching:
                text = (
                    f"The testimony matches {len(matching)} feasible "
                    f"{_plural(len(matching), 'scenario')} at "
                    f"{offsets_text([scenario['offset'] for scenario in matching])}; "
                    "it annotates the route and never makes one feasible."
                )
            else:
                text = (
                    "The testimony matches no feasible scenario; it is shown and "
                    "changes nothing."
                )
        else:
            text = (
                "The testimony could not be resolved to one marking and one "
                "destination, so it is shown verbatim and changes nothing."
            )
        claims.append(
            Claim(id="witness", text=text, evidence_ids=(witness["id"],))
        )

    # ------------------------------------------------------ next observation
    resolving = sorted(res.get("resolvingOffsets") or [])
    if status == "VERIFIED":
        next_text = "No further evidence is needed for identity."
        next_evidence = (clock_id,)
    elif status == "MISROUTED":
        next_text = (
            f"The required {required} cannot be in {destination} under any "
            "surviving scenario, so the delivery is wrong."
        )
        next_evidence = (travel_id, clock_id)
    elif status == "INCONSISTENT":
        next_text = (
            "Check the recorded timestamps, the clock calibration and the travel "
            "window before trusting any conclusion."
        )
        next_evidence = (travel_id, clock_id)
    elif resolving:
        first = min(resolving)
        at_resolving = _items_at_offsets(req, res, resolving)
        next_text = (
            f"Check whether B is at least {first} s ahead: at "
            f"{offsets_text(resolving)} only {_or_list(at_resolving)} can reach "
            f"{destination}."
        )
        below = [offset for offset in offsets if offset < first]
        if below:
            next_text += (
                f" At {offsets_text(below)} "
                f"{_or_list(_items_at_offsets(req, res, below))} also remain possible."
            )
        next_evidence = (clock_id,)
    else:
        next_text = (
            "No allowed offset settles identity. Ask for a direct view of the "
            "loaded case marking instead of another clock reading."
        )
        next_evidence = (clock_id,)
    claims.append(
        Claim(id="next_observation", text=next_text, evidence_ids=next_evidence)
    )

    # ------------------------------------------------------------- inventory
    claims.append(
        Claim(
            id="inventory",
            text=(
                "Identity comes from the sticker-to-item inventory and the "
                "one-to-one rule; arrival order never establishes it."
            ),
            evidence_ids=tuple(sorted(item_departures)),
        )
    )

    return claims
