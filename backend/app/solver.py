"""Deterministic solver (Dev A).

A pure function: reviewed snapshot in, verdict out. No model, no network, no
clock, no randomness, so a rehearsal and the demo night produce identical rows.

The order of operations is part of the contract:

1. offsets ascending, then arrival ids in lexical order against departures
   sorted by id — candidate order has to survive a calibration change;
2. one leg per departure, ``arrival.time - offset - departure.time`` in whole
   seconds, rejected when it falls outside the inclusive travel window (exactly
   ``min`` and exactly ``max`` are feasible);
3. ``CALIBRATION`` first, then one ``MIN:``/``MAX:`` per failed leg in departure
   order;
4. testimony is annotated on every row, feasible or rejected, and never changes
   feasibility.

Rows are enumerated over the **base** clock. A narrowed calibration excludes a
row; it does not delete it, which is what lets the screen say "clock exclusion"
instead of "impossible walking speed".
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from itertools import permutations
from typing import Any

from app.decision import Inventory, decide
from app.models import (
    Arrival,
    Departure,
    Leg,
    Scenario,
    SolveRequest,
    SolveResult,
    Witness,
    seconds_of_day,
)


def _recognized_witness(request: SolveRequest) -> Witness | None:
    """Testimony that actually names a known marking and a known destination.

    Anything else stays unresolved (``witnessMatch: null``) while the original
    sentence is shown verbatim. Testimony is soft evidence: it is never dropped
    and never promoted into a constraint.
    """
    witness = request.witness
    if witness is None or not witness.marking or not witness.destination:
        return None
    markings = {departure.marking for departure in request.departures}
    destinations = {arrival.destination for arrival in request.arrivals}
    if witness.marking not in markings or witness.destination not in destinations:
        return None
    return witness


def _witness_match(
    witness: Witness | None,
    departures: Sequence[Departure],
    arrivals: Mapping[str, Arrival],
    order: Sequence[str],
) -> bool | None:
    if witness is None:
        return None
    return any(
        departure.marking == witness.marking
        and arrivals[arrival_id].destination == witness.destination
        for departure, arrival_id in zip(departures, order, strict=True)
    )


def solve(snapshot: SolveRequest | Mapping[str, Any]) -> SolveResult:
    """Solve one reviewed snapshot.

    Accepts a validated request or the raw wire dict, so the solve route and the
    explanation route share one implementation.
    """
    request = (
        snapshot
        if isinstance(snapshot, SolveRequest)
        else SolveRequest.model_validate(snapshot)
    )

    departures = sorted(request.departures, key=lambda departure: departure.id)
    arrivals = {arrival.id: arrival for arrival in request.arrivals}
    arrival_ids = sorted(arrivals)

    allowed_offsets = (
        set(request.calibration.offsets) if request.calibration is not None else None
    )
    witness = _recognized_witness(request)
    travel = request.travel

    scenarios: list[Scenario] = []
    for offset in request.clock.offsets:
        for order in permutations(arrival_ids):
            violations: list[str] = []
            if allowed_offsets is not None and offset not in allowed_offsets:
                violations.append("CALIBRATION")

            legs: list[Leg] = []
            for departure, arrival_id in zip(departures, order, strict=True):
                seconds = (
                    seconds_of_day(arrivals[arrival_id].time)
                    - offset
                    - seconds_of_day(departure.time)
                )
                legs.append(
                    Leg(
                        departureId=departure.id,
                        arrivalId=arrival_id,
                        seconds=seconds,
                    )
                )
                if seconds < travel.min:
                    violations.append(f"MIN:{departure.id}")
                elif seconds > travel.max:
                    violations.append(f"MAX:{departure.id}")

            scenarios.append(
                Scenario(
                    offset=offset,
                    legs=legs,
                    violations=violations,
                    witnessMatch=_witness_match(witness, departures, arrivals, order),
                )
            )

    return decide(scenarios, Inventory.from_request(request))
