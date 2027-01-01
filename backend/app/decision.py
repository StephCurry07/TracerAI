"""Decision helpers over a solved snapshot (minimum evidence discovery).

Kept separate from the solver so explanation and future what-if code can ask
which item a set of offsets resolves without re-deriving the scenario tables.
"""

from __future__ import annotations

from collections.abc import Iterable

from app.models import Scenario, SolveRequest, SolveResult


def target_arrival_id(snapshot: SolveRequest) -> str:
    for arrival in snapshot.arrivals:
        if arrival.destination == snapshot.target.destination:
            return arrival.id
    raise ValueError("Target destination does not match an arrival")


def target_item_for_scenario(snapshot: SolveRequest, scenario: Scenario) -> str:
    arrival_id = target_arrival_id(snapshot)
    departure_id = next(leg.departureId for leg in scenario.legs if leg.arrivalId == arrival_id)
    return next(departure.item for departure in snapshot.departures if departure.id == departure_id)


def items_for_offsets(
    snapshot: SolveRequest, result: SolveResult, offsets: Iterable[int]
) -> set[str]:
    """Inventory items still possible for the target at the given offsets."""
    wanted = set(offsets)
    return {
        target_item_for_scenario(snapshot, scenario)
        for scenario in result.scenarios
        if not scenario.violations and scenario.offset in wanted
    }
