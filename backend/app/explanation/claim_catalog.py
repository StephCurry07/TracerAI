from dataclasses import dataclass
from typing import Any, Sequence

from app.models import Arrival, Departure, Scenario, SolveRequest
from app.decision import Inventory, item_reaching_target
from app.time_utils import format_time, parse_time


@dataclass(frozen=True)
class AllowedClaim:
    id: str
    text: str
    evidence_ids: tuple[str, ...]
    kind: str = "support"
    required: bool = False
    status: str | None = None


def _format_offset(offset: int) -> str:
    if offset > 0:
        return f"+{offset} s"
    if offset < 0:
        return f"{offset} s"
    return "0 s"


def _format_offsets(offsets: Sequence[int]) -> str:
    return _join_with_and([_format_offset(offset) for offset in offsets])


def _join_with_and(items: Sequence[str]) -> str:
    values = list(items)
    if not values:
        return ""
    if len(values) == 1:
        return values[0]
    if len(values) == 2:
        return f"{values[0]} and {values[1]}"
    return f"{', '.join(values[:-1])} and {values[-1]}"


def _format_item_list(items: Sequence[str]) -> str:
    values = list(items)
    if not values:
        return "no item"
    if len(values) == 1:
        return values[0]
    if len(values) == 2:
        return f"{values[0]} or {values[1]}"
    return f"{', '.join(values[:-1])} or {values[-1]}"


def _capitalize(value: str) -> str:
    return value[:1].upper() + value[1:]


def _bound_phrase(minimum: int, maximum: int) -> str:
    return f"{minimum}–{maximum} s"


def _seconds_range(values: Sequence[int]) -> str:
    low = min(values)
    high = max(values)
    if low == high:
        return f"{low} s"
    return f"{low}–{high} s"


def _core_evidence_ids(snapshot: Any) -> tuple[str, ...]:
    departures = sorted(getattr(snapshot, "departures", []) or [], key=lambda item: item.id)
    arrivals = sorted(getattr(snapshot, "arrivals", []) or [], key=lambda item: item.id)
    ids = [departure.id for departure in departures]
    ids.extend(arrival.id for arrival in arrivals)
    for attribute in ("travel", "clock", "calibration"):
        record = getattr(snapshot, attribute, None)
        if record is not None:
            ids.append(record.id)
    return tuple(ids)


def _feasible_scenarios(result: Any) -> list[Scenario]:
    return [scenario for scenario in result.scenarios if not scenario.violations]


def _feasible_offsets(result: Any) -> list[int]:
    return sorted({scenario.offset for scenario in _feasible_scenarios(result)})


def _decision_claim(snapshot: Any, result: Any) -> AllowedClaim:
    destination = snapshot.target.destination
    required_item = snapshot.target.requiredItem
    possible_items = list(result.possibleItems)
    status = result.status
    if status == "INCOMPLETE":
        text = "A required observation needs review before a decision can be made."
    elif status == "INCONCLUSIVE":
        text = (
            f"Either {_format_item_list(possible_items)} could be in the {destination} van; "
            "the evidence does not settle which item was delivered."
        )
    elif status == "VERIFIED":
        text = f"{_capitalize(required_item)} confirmed in the {destination} van. Do not recall."
    elif status == "MISROUTED":
        delivered = possible_items[0] if possible_items else "wrong item"
        text = (
            f"The {destination} van has the {delivered}, not the required {required_item}. "
            f"Recall the {destination} van."
        )
    else:
        text = "No route fits the current evidence; check timestamps, calibration and travel bounds."
    return AllowedClaim(
        id="decision",
        text=text,
        evidence_ids=_core_evidence_ids(snapshot),
        kind="decision",
        required=True,
        status=status,
    )


def _counts_claim(snapshot: Any, result: Any) -> AllowedClaim:
    total = len(result.scenarios)
    if result.feasibleCount == 0:
        text = f"None of the {total} timing scenarios survive; no distinct assignment satisfies every constraint."
    else:
        noun = "assignment" if result.assignmentCount == 1 else "assignments"
        verb = "survives" if result.feasibleCount == 1 else "survive"
        text = (
            f"{result.feasibleCount} of {total} timing scenarios {verb} across "
            f"{result.assignmentCount} distinct {noun}."
        )
    return AllowedClaim(id="counts", text=text, evidence_ids=_core_evidence_ids(snapshot), kind="calculation")


def _constraints_claim(snapshot: SolveRequest) -> AllowedClaim:
    clock = snapshot.clock
    calibration = snapshot.calibration
    if calibration is None:
        return AllowedClaim(
            id="clock",
            text=f"The clock offsets under consideration are {_format_offsets(clock.offsets)}.",
            evidence_ids=(clock.id,),
            kind="constraints",
        )

    base_offsets = list(clock.offsets)
    calibration_offsets = list(calibration.offsets)
    allowed_offsets = sorted(set(base_offsets) & set(calibration_offsets))
    excluded_offsets = [offset for offset in base_offsets if offset not in set(calibration_offsets)]
    evidence_ids = (clock.id, calibration.id)
    if not allowed_offsets:
        return AllowedClaim(
            id="calibration",
            text=(
                f"The calibration offsets {_format_offsets(calibration_offsets)} do not intersect "
                f"the clock offsets {_format_offsets(base_offsets)}, so every scenario is excluded."
            ),
            evidence_ids=evidence_ids,
            kind="constraints",
        )

    if calibration.timeA is not None and calibration.timeB is not None and len(calibration_offsets) == 1:
        prefix = (
            f"The flash calibration on A at {calibration.timeA} and B at {calibration.timeB} "
            f"fixes the offset at {_format_offset(calibration_offsets[0])}"
        )
    else:
        prefix = f"Calibration narrows the allowed clock offsets to {_format_offsets(allowed_offsets)}"

    if excluded_offsets:
        verb = "is" if len(excluded_offsets) == 1 else "are"
        text = f"{prefix}; {_format_offsets(excluded_offsets)} {verb} excluded by calibration."
    else:
        text = f"{prefix}."
    return AllowedClaim(id="calibration", text=text, evidence_ids=evidence_ids, kind="constraints")


def _identity_claim(snapshot: SolveRequest, result: Any) -> AllowedClaim | None:
    if result.status in ("VERIFIED", "MISROUTED"):
        if not result.possibleItems:
            return None
        item = result.possibleItems[0]
        offsets = list(result.resolvingOffsets) or _feasible_offsets(result)
        if not offsets:
            return None
        text = (
            f"Every surviving offset ({_format_offsets(offsets)}) puts {item} in the "
            f"{snapshot.target.destination} van."
        )
        return AllowedClaim(
            id="identity",
            text=text,
            evidence_ids=_core_evidence_ids(snapshot),
            kind="identity",
        )

    if result.status != "INCONCLUSIVE":
        return None

    destination = snapshot.target.destination
    feasible = _feasible_scenarios(result)
    feasible_offsets = _feasible_offsets(result)
    resolving_offsets = [offset for offset in result.resolvingOffsets if offset in feasible_offsets]
    non_resolving_offsets = [offset for offset in feasible_offsets if offset not in set(resolving_offsets)]
    inventory = Inventory.from_request(snapshot)
    items_by_offset: dict[int, list[str]] = {}
    for offset in feasible_offsets:
        items_by_offset[offset] = sorted(
            {
                item
                for scenario in feasible
                if scenario.offset == offset
                if (item := item_reaching_target(scenario, inventory)) is not None
            }
        )

    if not resolving_offsets:
        if feasible_offsets:
            descriptions = "; ".join(
                f"{_format_offset(offset)} allows {_format_item_list(items_by_offset[offset])}"
                for offset in feasible_offsets
            )
            text = f"No surviving offset settles the target: {descriptions} to reach the {destination} van."
        else:
            text = "No surviving offset settles the target."
        return AllowedClaim(
            id="identity",
            text=text,
            evidence_ids=_core_evidence_ids(snapshot),
            kind="identity",
        )

    resolving_by_item: dict[str, list[int]] = {}
    for offset in resolving_offsets:
        items = items_by_offset.get(offset, [])
        if len(items) == 1:
            resolving_by_item.setdefault(items[0], []).append(offset)
    ordered_groups = sorted(resolving_by_item.items(), key=lambda pair: min(pair[1]))
    resolving_phrases = [
        f"At {_format_offsets(offsets)}, every surviving route puts {item} in the {destination} van"
        for item, offsets in ordered_groups
    ]
    base = "; ".join(resolving_phrases)
    if non_resolving_offsets:
        clauses = [
            f"at {_format_offset(offset)}, {_format_item_list(items_by_offset[offset])} remain possible"
            for offset in non_resolving_offsets
        ]
        text = f"{base}; {'; '.join(clauses)}."
    else:
        text = f"{base}; the surviving offsets disagree on the target item."
    return AllowedClaim(
        id="identity",
        text=text,
        evidence_ids=_core_evidence_ids(snapshot),
        kind="identity",
    )


def _surviving_assignment_claim(
    snapshot: SolveRequest,
    result: Any,
    departures_by_id: dict[str, Departure],
    arrivals_by_id: dict[str, Arrival],
) -> AllowedClaim | None:
    feasible = _feasible_scenarios(result)
    if not feasible:
        return None
    offsets = sorted({scenario.offset for scenario in feasible})
    first_legs = feasible[0].legs
    leg_phrases: list[str] = []
    for leg in first_legs:
        departure = departures_by_id[leg.departureId]
        arrival = arrivals_by_id[leg.arrivalId]
        seconds_values = [
            candidate_leg.seconds
            for scenario in feasible
            for candidate_leg in scenario.legs
            if candidate_leg.departureId == leg.departureId and candidate_leg.arrivalId == leg.arrivalId
        ]
        if not seconds_values:
            continue
        leg_phrases.append(
            f"{departure.id} ({departure.marking}, {departure.item}) to {arrival.destination} "
            f"({arrival.id}) in {_seconds_range(seconds_values)}"
        )
    if not leg_phrases:
        return None
    if len(offsets) == 1:
        prefix = f"At {_format_offset(offsets[0])}, the surviving one-to-one assignment sends "
    else:
        prefix = f"Across offsets {_format_offsets(offsets)}, the surviving one-to-one assignment sends "
    text = (
        f"{prefix}{_join_with_and(leg_phrases)}, both within the "
        f"{_bound_phrase(snapshot.travel.min, snapshot.travel.max)} inclusive bound."
    )
    return AllowedClaim(
        id="legs",
        text=text,
        evidence_ids=_core_evidence_ids(snapshot),
        kind="calculation",
    )


def _rejection_claims(
    snapshot: SolveRequest,
    result: Any,
    departures_by_id: dict[str, Departure],
    arrivals_by_id: dict[str, Arrival],
) -> list[AllowedClaim]:
    feasible_offsets = _feasible_offsets(result)
    if not feasible_offsets:
        return []
    feasible_offset_set = set(feasible_offsets)
    groups: dict[tuple[str, str, str], list[tuple[int, int]]] = {}
    for scenario in result.scenarios:
        if scenario.offset not in feasible_offset_set:
            continue
        for violation in scenario.violations:
            if violation.startswith("MIN:"):
                code = "MIN"
                departure_id = violation.split(":", 1)[1]
            elif violation.startswith("MAX:"):
                code = "MAX"
                departure_id = violation.split(":", 1)[1]
            else:
                continue
            leg = next((candidate for candidate in scenario.legs if candidate.departureId == departure_id), None)
            if leg is None:
                continue
            groups.setdefault((departure_id, leg.arrivalId, code), []).append((scenario.offset, leg.seconds))

    departure_order = {
        departure.id: index
        for index, departure in enumerate(sorted(snapshot.departures, key=lambda item: item.id))
    }
    ordered_groups = sorted(
        groups.items(),
        key=lambda item: (
            departure_order.get(item[0][0], 0),
            item[0][1],
            item[0][2],
        ),
    )
    claims: list[AllowedClaim] = []
    for (departure_id, arrival_id, code), pairs in ordered_groups:
        departure = departures_by_id[departure_id]
        arrival = arrivals_by_id[arrival_id]
        unique_pairs = sorted(dict(pairs).items())
        bound = snapshot.travel.min if code == "MIN" else snapshot.travel.max
        relation = "below" if code == "MIN" else "above"
        bound_word = "minimum" if code == "MIN" else "maximum"
        if len(unique_pairs) == 1:
            offset, seconds = unique_pairs[0]
            corrected = format_time(parse_time(arrival.time) - offset)
            text = (
                f"At {_format_offset(offset)}, {arrival.destination}'s recorded {arrival.time} becomes "
                f"{corrected}; {departure.marking} ({departure.id}) left at {departure.time}, so the "
                f"{seconds} s trip is {relation} the {bound} s {bound_word}."
            )
        else:
            timings = _join_with_and(
                [f"{seconds} s at {_format_offset(offset)}" for offset, seconds in unique_pairs]
            )
            text = (
                f"Sending {departure.marking} ({departure.id}) to {arrival.destination} ({arrival.id}) "
                f"would take {timings}, {relation} the {bound} s {bound_word}."
            )
        evidence_ids = (departure.id, arrival.id, snapshot.travel.id, snapshot.clock.id)
        if snapshot.calibration is not None:
            evidence_ids += (snapshot.calibration.id,)
        claims.append(
            AllowedClaim(
                id=f"rejection:{departure_id}:{arrival_id}:{code}",
                text=text,
                evidence_ids=evidence_ids,
                kind="rejection",
            )
        )
    return claims


def _boundary_claims(snapshot: SolveRequest, result: Any) -> list[AllowedClaim]:
    feasible = _feasible_scenarios(result)
    boundary_by_offset: dict[int, list[tuple[str, str, int]]] = {}
    for scenario in feasible:
        for leg in scenario.legs:
            if leg.seconds == snapshot.travel.min or leg.seconds == snapshot.travel.max:
                entry = (leg.departureId, leg.arrivalId, leg.seconds)
                bucket = boundary_by_offset.setdefault(scenario.offset, [])
                if entry not in bucket:
                    bucket.append(entry)
    claims: list[AllowedClaim] = []
    for offset in sorted(boundary_by_offset):
        legs = sorted(boundary_by_offset[offset], key=lambda item: item[0])
        phrases: list[str] = []
        for departure_id, arrival_id, seconds in legs:
            if snapshot.travel.min == snapshot.travel.max:
                descriptor = f"the inclusive bound of {snapshot.travel.min} s"
            elif seconds == snapshot.travel.min:
                descriptor = "the inclusive minimum"
            else:
                descriptor = "the inclusive maximum"
            phrases.append(f"{departure_id}→{arrival_id} takes {seconds} s ({descriptor})")
        if len(phrases) == 1:
            tail = "the boundary endpoint is legal"
        elif len(phrases) == 2:
            tail = "both boundary legs are legal"
        else:
            tail = "all boundary legs are legal"
        text = f"At {_format_offset(offset)}, {_join_with_and(phrases)}, so {tail}."
        claims.append(
            AllowedClaim(
                id=f"boundary:{offset}",
                text=text,
                evidence_ids=_core_evidence_ids(snapshot),
                kind="calculation",
            )
        )
    return claims


def _inconsistency_claim(snapshot: SolveRequest, result: Any) -> AllowedClaim:
    total = len(result.scenarios)
    bound_phrase = _bound_phrase(snapshot.travel.min, snapshot.travel.max)
    if snapshot.calibration is not None and all("CALIBRATION" in scenario.violations for scenario in result.scenarios):
        return AllowedClaim(
            id="inconsistency",
            text=(
                f"Calibration excludes every candidate offset ({_format_offsets(snapshot.clock.offsets)}), "
                "leaving no feasible scenario."
            ),
            evidence_ids=_core_evidence_ids(snapshot),
            kind="constraint",
        )
    bound_violations = [
        scenario
        for scenario in result.scenarios
        if any(violation.startswith(("MIN:", "MAX:")) for violation in scenario.violations)
    ]
    if bound_violations:
        best = min(
            bound_violations,
            key=lambda scenario: (
                sum(1 for violation in scenario.violations if violation.startswith(("MIN:", "MAX:"))),
                result.scenarios.index(scenario),
            ),
        )
        leg_phrases: list[str] = []
        for leg in best.legs:
            if leg.seconds < snapshot.travel.min:
                status = f"below the {snapshot.travel.min} s minimum"
            elif leg.seconds > snapshot.travel.max:
                status = f"above the {snapshot.travel.max} s maximum"
            else:
                status = "within bounds"
            leg_phrases.append(f"{leg.departureId}→{leg.arrivalId} takes {leg.seconds} s ({status})")
        text = (
            f"The {bound_phrase} travel bound rejects every candidate: at {_format_offset(best.offset)}, "
            f"{_join_with_and(leg_phrases)}; all {total} scenarios fail."
        )
    else:
        text = (
            f"The {bound_phrase} travel bound rejects every candidate; no assignment satisfies both legs "
            f"across the {total} scenarios."
        )
    return AllowedClaim(
        id="inconsistency",
        text=text,
        evidence_ids=_core_evidence_ids(snapshot),
        kind="constraint",
    )


def _inventory_claim(snapshot: Any) -> AllowedClaim:
    departures = sorted(getattr(snapshot, "departures", []) or [], key=lambda item: item.id)
    phrases = [f"{departure.marking} ({departure.id}) to the {departure.item} case" for departure in departures]
    text = (
        f"Desk observations link {_join_with_and(phrases)}; each one-to-one assignment pairs "
        "every departure with exactly one arrival."
    )
    return AllowedClaim(
        id="inventory",
        text=text,
        evidence_ids=tuple(departure.id for departure in departures),
        kind="inventory",
    )


def _witness_claim(snapshot: Any, result: Any) -> AllowedClaim | None:
    witness = getattr(snapshot, "witness", None)
    if witness is None:
        return None
    if witness.marking is None or witness.destination is None:
        text = (
            "The witness statement is preserved as text, but its references are unresolved, "
            "so it does not annotate any route."
        )
    else:
        feasible = _feasible_scenarios(result)
        matches = sum(1 for scenario in feasible if scenario.witnessMatch is True)
        if feasible:
            text = (
                f"The witness statement links {witness.marking} to {witness.destination}; it matches "
                f"{matches} of {len(feasible)} feasible scenarios and does not change feasibility."
            )
        else:
            text = (
                f"The witness statement links {witness.marking} to {witness.destination}; no feasible "
                "scenario exists to annotate, and it does not change feasibility."
            )
    return AllowedClaim(
        id="witness",
        text=text,
        evidence_ids=(witness.id,),
        kind="witness",
    )


def _next_observation_claim(snapshot: SolveRequest, result: Any) -> AllowedClaim | None:
    if result.status == "VERIFIED":
        return AllowedClaim(
            id="next-observation",
            text="No further evidence is needed for identity.",
            evidence_ids=_core_evidence_ids(snapshot),
            kind="next",
        )
    if result.status != "INCONCLUSIVE":
        return None
    feasible_offsets = _feasible_offsets(result)
    resolving_offsets = [offset for offset in result.resolvingOffsets if offset in set(feasible_offsets)]
    non_resolving_offsets = [offset for offset in feasible_offsets if offset not in set(resolving_offsets)]
    if not resolving_offsets:
        if non_resolving_offsets:
            text = (
                f"No surviving offset settles identity ({_format_offsets(non_resolving_offsets)} still allows "
                "multiple items); request direct evidence of a loaded case marking."
            )
        else:
            text = "Request direct evidence of a loaded case marking."
    elif non_resolving_offsets:
        minimum_resolving = min(resolving_offsets)
        if minimum_resolving > max(non_resolving_offsets):
            text = (
                f"Checking whether B is at least {minimum_resolving} s ahead would settle identity; if only "
                f"{_format_offsets(non_resolving_offsets)} holds, request direct evidence of a loaded case marking."
            )
        else:
            text = (
                f"Offsets {_format_offsets(resolving_offsets)} settle identity while "
                f"{_format_offsets(non_resolving_offsets)} remain ambiguous; narrow the clock range or request "
                "direct evidence of a loaded case marking."
            )
    else:
        text = (
            "Each surviving offset settles a single item, but they disagree on which item; request direct "
            "evidence of a loaded case marking or narrow the clock further."
        )
    return AllowedClaim(
        id="next-observation",
        text=text,
        evidence_ids=_core_evidence_ids(snapshot),
        kind="next",
    )


def build_claim_catalog(snapshot: Any, result: Any) -> list[AllowedClaim]:
    status = result.status
    if status == "INCOMPLETE":
        return [_decision_claim(snapshot, result)]

    departures = sorted(snapshot.departures, key=lambda item: item.id)
    arrivals = sorted(snapshot.arrivals, key=lambda item: item.id)
    departures_by_id = {departure.id: departure for departure in departures}
    arrivals_by_id = {arrival.id: arrival for arrival in arrivals}

    claims: list[AllowedClaim] = [
        _decision_claim(snapshot, result),
        _counts_claim(snapshot, result),
        _constraints_claim(snapshot),
    ]

    identity = _identity_claim(snapshot, result)
    if identity is not None:
        claims.append(identity)

    if status in ("VERIFIED", "MISROUTED"):
        assignment = _surviving_assignment_claim(snapshot, result, departures_by_id, arrivals_by_id)
        if assignment is not None:
            claims.append(assignment)

    if status == "INCONSISTENT":
        claims.append(_inconsistency_claim(snapshot, result))
    else:
        claims.extend(_rejection_claims(snapshot, result, departures_by_id, arrivals_by_id))
        claims.extend(_boundary_claims(snapshot, result))

    claims.append(_inventory_claim(snapshot))
    witness = _witness_claim(snapshot, result)
    if witness is not None:
        claims.append(witness)
    next_observation = _next_observation_claim(snapshot, result)
    if next_observation is not None:
        claims.append(next_observation)
    return claims
