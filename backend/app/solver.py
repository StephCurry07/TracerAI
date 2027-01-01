from itertools import permutations

from app.models import Leg, Scenario, SolveRequest, SolveResponse, SolveStatus
from app.time_utils import parse_time


def target_arrival_id(snapshot: SolveRequest) -> str:
    for arrival in snapshot.arrivals:
        if arrival.destination == snapshot.target.destination:
            return arrival.id
    raise ValueError("Target destination does not match an arrival")


def target_item_for_scenario(snapshot: SolveRequest, scenario: Scenario) -> str:
    arrival_id = target_arrival_id(snapshot)
    departure_id = next(leg.departureId for leg in scenario.legs if leg.arrivalId == arrival_id)
    return next(departure.item for departure in snapshot.departures if departure.id == departure_id)


def solve(snapshot: SolveRequest) -> SolveResponse:
    departures = sorted(snapshot.departures, key=lambda departure: departure.id)
    departures_by_id = {departure.id: departure for departure in departures}
    arrivals_by_id = {arrival.id: arrival for arrival in snapshot.arrivals}
    arrival_ids = sorted(arrivals_by_id)

    departure_seconds = {departure.id: parse_time(departure.time) for departure in departures}
    arrival_seconds = {arrival_id: parse_time(arrival.time) for arrival_id, arrival in arrivals_by_id.items()}

    offsets = list(snapshot.clock.offsets)
    calibration_offsets = set(snapshot.calibration.offsets) if snapshot.calibration is not None else None

    witness = snapshot.witness
    witness_marking = witness.marking if witness is not None else None
    witness_destination = witness.destination if witness is not None else None
    witness_resolved = (
        witness is not None
        and witness_marking is not None
        and witness_destination is not None
        and any(departure.marking == witness_marking for departure in departures)
        and any(arrival.destination == witness_destination for arrival in snapshot.arrivals)
    )

    scenarios: list[Scenario] = []
    for offset in offsets:
        calibration_excluded = calibration_offsets is not None and offset not in calibration_offsets
        for arrival_order in permutations(arrival_ids):
            legs: list[Leg] = []
            for departure, arrival_id in zip(departures, arrival_order):
                seconds = arrival_seconds[arrival_id] - offset - departure_seconds[departure.id]
                legs.append(Leg(departureId=departure.id, arrivalId=arrival_id, seconds=seconds))

            violations: list[str] = []
            if calibration_excluded:
                violations.append("CALIBRATION")
            for leg in legs:
                if leg.seconds < snapshot.travel.min:
                    violations.append(f"MIN:{leg.departureId}")
                elif leg.seconds > snapshot.travel.max:
                    violations.append(f"MAX:{leg.departureId}")

            witness_match: bool | None = None
            if witness_resolved:
                witness_match = any(
                    departures_by_id[leg.departureId].marking == witness_marking
                    and arrivals_by_id[leg.arrivalId].destination == witness_destination
                    for leg in legs
                )

            scenarios.append(
                Scenario(
                    offset=offset,
                    legs=legs,
                    violations=violations,
                    witnessMatch=witness_match,
                )
            )

    survivors = [scenario for scenario in scenarios if not scenario.violations]
    feasible_by_offset: dict[int, list[Scenario]] = {}
    for scenario in survivors:
        feasible_by_offset.setdefault(scenario.offset, []).append(scenario)

    possible_items = sorted({target_item_for_scenario(snapshot, scenario) for scenario in survivors})
    assignments = {tuple(leg.arrivalId for leg in scenario.legs) for scenario in survivors}

    resolving_offsets = [
        offset
        for offset in sorted(feasible_by_offset)
        if len({target_item_for_scenario(snapshot, scenario) for scenario in feasible_by_offset[offset]}) == 1
    ]

    status: SolveStatus
    if not survivors:
        status = "INCONSISTENT"
    elif len(possible_items) > 1:
        status = "INCONCLUSIVE"
    elif possible_items[0] == snapshot.target.requiredItem:
        status = "VERIFIED"
    else:
        status = "MISROUTED"

    return SolveResponse(
        status=status,
        feasibleCount=len(survivors),
        assignmentCount=len(assignments),
        possibleItems=possible_items,
        resolvingOffsets=resolving_offsets,
        scenarios=scenarios,
    )
