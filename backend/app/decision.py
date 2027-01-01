"""Decision layer (Dev A).

The verdict is derived from *all* feasible assignments, never from one selected
row and never from arrival order. Everything here is pure: it takes rows the
solver enumerated plus the reviewed request, and returns the four wire values
the UI reads.

Two rules that are easy to get wrong and are pinned by the fixtures:

* ``resolvingOffsets`` means "the survivors at this offset agree", not "the
  answer is correct". ``venue2`` reports ``[7]`` while its only survivor puts the
  *mixer* in the east van.
* an offset with no survivors contributes nothing: it can never resolve or
  suggest anything.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

from app.models import Scenario, SolveRequest, SolveResult, SolveStatus


@dataclass(frozen=True, slots=True)
class Inventory:
    """The request lookups a decision needs, built once per solve.

    Kept separate from the observations on purpose: the sticker-to-item mapping
    is the operator's inventory, and the target is the operational requirement.
    Neither is inferred from the other.
    """

    #: departure id -> inventory item
    items: Mapping[str, str]
    #: arrival id -> destination
    destinations: Mapping[str, str]
    target_destination: str
    required_item: str

    @classmethod
    def from_request(cls, request: SolveRequest) -> Inventory:
        return cls(
            items={departure.id: departure.item for departure in request.departures},
            destinations={
                arrival.id: arrival.destination for arrival in request.arrivals
            },
            target_destination=request.target.destination,
            required_item=request.target.requiredItem,
        )


def feasible_rows(scenarios: Sequence[Scenario]) -> list[Scenario]:
    """Survivors. Filter on violations, never on array position."""
    return [row for row in scenarios if not row.violations]


def item_reaching_target(row: Scenario, inventory: Inventory) -> str | None:
    """The item this assignment delivers to the target destination."""
    for leg in row.legs:
        if inventory.destinations[leg.arrivalId] == inventory.target_destination:
            return inventory.items[leg.departureId]
    return None


def _items_by_offset(
    rows: Sequence[Scenario], inventory: Inventory
) -> dict[int, set[str]]:
    by_offset: dict[int, set[str]] = {}
    for row in rows:
        item = item_reaching_target(row, inventory)
        if item is None:
            continue
        by_offset.setdefault(row.offset, set()).add(item)
    return by_offset


def resolving_offsets(rows: Sequence[Scenario], inventory: Inventory) -> list[int]:
    """Offsets at which every survivor agrees on the item reaching the target.

    Agreement is not correctness: an offset can resolve identity to the *wrong*
    item, which is exactly what a MISROUTED verdict reports.
    """
    return sorted(
        offset for offset, items in _items_by_offset(rows, inventory).items() if len(items) == 1
    )


def items_for_offsets(
    request: SolveRequest, result: SolveResult, offsets: Iterable[int]
) -> set[str]:
    """Minimum evidence discovery over a clock range.

    The union of target items allowed by the feasible scenarios inside the
    range. One distinct item settles the load; an empty set means the range is
    inconsistent; more than one leaves it uncertain.
    """
    wanted = set(offsets)
    inventory = Inventory.from_request(request)
    found: set[str] = set()
    for row in feasible_rows(result.scenarios):
        if row.offset not in wanted:
            continue
        item = item_reaching_target(row, inventory)
        if item is not None:
            found.add(item)
    return found


def decide(scenarios: Sequence[Scenario], inventory: Inventory) -> SolveResult:
    """Assemble the wire result from every enumerated row."""
    rows = feasible_rows(scenarios)
    possible = sorted(
        {
            item
            for item in (item_reaching_target(row, inventory) for row in rows)
            if item is not None
        }
    )
    assignments = {tuple(leg.arrivalId for leg in row.legs) for row in rows}

    status: SolveStatus
    if not rows:
        status = "INCONSISTENT"
    elif len(possible) != 1:
        status = "INCONCLUSIVE"
    elif possible[0] == inventory.required_item:
        status = "VERIFIED"
    else:
        status = "MISROUTED"

    return SolveResult(
        status=status,
        feasibleCount=len(rows),
        assignmentCount=len(assignments),
        possibleItems=possible,
        resolvingOffsets=resolving_offsets(rows, inventory),
        scenarios=list(scenarios),
    )
