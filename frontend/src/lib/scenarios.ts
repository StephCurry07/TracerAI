/**
 * Pure display helpers over a solver response.
 *
 * These functions group and label what the backend already decided. They never
 * compute feasibility, counts or a verdict — the UI must not guess a verdict
 * from the selected row (FRONTEND.md §6.5).
 */
import type { Scenario, SolveRequest, SolveResult } from '@/api/contracts'

/** One departure-to-arrival pair inside a scenario. */
export interface AssignmentPair {
  departureId: string
  arrivalId: string
}

/**
 * Distinct delivery hypothesis: the ordered departure -> arrival mapping,
 * ignoring the clock offset. Two scenarios can support the same assignment.
 */
export interface AssignmentGroup {
  /** Stable key: "E01>E03|E02>E04". */
  key: string
  pairs: AssignmentPair[]
  /** "E01 → E03 · E02 → E04" */
  label: string
  scenarios: Scenario[]
  feasibleScenarios: Scenario[]
  feasibleOffsets: number[]
  /** Offsets where this assignment was enumerated but rejected. */
  rejectedOffsets: number[]
  /** Items that would be in the target destination under this assignment. */
  targetItems: string[]
}

export function pairsOf(scenario: Scenario): AssignmentPair[] {
  return [...scenario.legs]
    .sort((a, b) => a.departureId.localeCompare(b.departureId))
    .map((leg) => ({ departureId: leg.departureId, arrivalId: leg.arrivalId }))
}

export function assignmentKey(scenario: Scenario): string {
  return pairsOf(scenario)
    .map((pair) => `${pair.departureId}>${pair.arrivalId}`)
    .join('|')
}

export function assignmentLabel(pairs: readonly AssignmentPair[]): string {
  return pairs.map((pair) => `${pair.departureId} → ${pair.arrivalId}`).join(' · ')
}

/** Stable row key across calibration changes: offset plus mapping. */
export function scenarioKey(scenario: Scenario): string {
  return `${scenario.offset}:${assignmentKey(scenario)}`
}

export function isFeasible(scenario: Scenario): boolean {
  return scenario.violations.length === 0
}

/** Sorted unique offsets that keep at least one feasible assignment. */
export function feasibleOffsets(result: SolveResult): number[] {
  return [
    ...new Set(
      result.scenarios.filter(isFeasible).map((scenario) => scenario.offset),
    ),
  ].sort((a, b) => a - b)
}

/** The departure whose leg ends at the target destination, if any. */
export function targetLeg(scenario: Scenario, request: SolveRequest) {
  const arrivingAtTarget = new Set(
    request.arrivals
      .filter((arrival) => arrival.destination === request.target.destination)
      .map((arrival) => arrival.id),
  )
  return (
    scenario.legs.find((leg) => arrivingAtTarget.has(leg.arrivalId)) ?? null
  )
}

/** Inventory key that would sit in the target destination for this scenario. */
export function targetItemFor(
  scenario: Scenario,
  request: SolveRequest,
): string | null {
  const leg = targetLeg(scenario, request)
  if (!leg) return null
  const departure = request.departures.find(
    (candidate) => candidate.id === leg.departureId,
  )
  return departure?.item ?? null
}

export function departureById(request: SolveRequest, id: string) {
  return request.departures.find((departure) => departure.id === id) ?? null
}

export function arrivalById(request: SolveRequest, id: string) {
  return request.arrivals.find((arrival) => arrival.id === id) ?? null
}

function uniqueItems(items: (string | null)[]): string[] {
  return [...new Set(items.filter((item): item is string => Boolean(item)))].sort()
}

/** Group every enumerated scenario by its delivery hypothesis, in order. */
export function groupByAssignment(result: SolveResult): AssignmentGroup[] {
  const groups = new Map<string, AssignmentGroup>()
  for (const scenario of result.scenarios) {
    const key = assignmentKey(scenario)
    let group = groups.get(key)
    if (!group) {
      const pairs = pairsOf(scenario)
      group = {
        key,
        pairs,
        label: assignmentLabel(pairs),
        scenarios: [],
        feasibleScenarios: [],
        feasibleOffsets: [],
        rejectedOffsets: [],
        targetItems: [],
      }
      groups.set(key, group)
    }
    group.scenarios.push(scenario)
  }
  return [...groups.values()].map((group) => {
    const feasible = group.scenarios.filter(isFeasible)
    return {
      ...group,
      feasibleScenarios: feasible,
      feasibleOffsets: [...new Set(feasible.map((s) => s.offset))].sort(
        (a, b) => a - b,
      ),
      rejectedOffsets: [
        ...new Set(
          group.scenarios.filter((s) => !isFeasible(s)).map((s) => s.offset),
        ),
      ].sort((a, b) => a - b),
    }
  })
}

/** Attach the target item each assignment would deliver, per group. */
export function withTargetItems(
  groups: readonly AssignmentGroup[],
  request: SolveRequest,
): AssignmentGroup[] {
  return groups.map((group) => ({
    ...group,
    targetItems: uniqueItems(
      group.feasibleScenarios.map((scenario) => targetItemFor(scenario, request)),
    ),
  }))
}

export type ViolationKind = 'CALIBRATION' | 'MIN' | 'MAX' | 'UNKNOWN'

export interface DecodedViolation {
  kind: ViolationKind
  departureId: string | null
  text: string
}

/**
 * Decode "CALIBRATION", "MIN:E02" or "MAX:E01" against the scenario and the
 * active bound, so a rejected row explains itself instead of implying an
 * impossible walking speed (FRONTEND.md §7).
 */
export function decodeViolation(
  violation: string,
  scenario: Scenario,
  request: SolveRequest,
): DecodedViolation {
  if (violation === 'CALIBRATION') {
    return {
      kind: 'CALIBRATION',
      departureId: null,
      text: `${formatOffsetInline(scenario.offset)} is excluded by the calibration`,
    }
  }
  const [code, departureId] = violation.split(':')
  const kind: ViolationKind =
    code === 'MIN' ? 'MIN' : code === 'MAX' ? 'MAX' : 'UNKNOWN'
  const leg = scenario.legs.find((item) => item.departureId === departureId)
  const departure = departureId
    ? request.departures.find((item) => item.id === departureId)
    : null
  const who = departure
    ? `${departureId} (${departure.marking ?? 'marking unknown'} · ${departure.item})`
    : (departureId ?? 'unknown leg')
  if (!leg) {
    return { kind, departureId: departureId ?? null, text: `${who}: bound violated` }
  }
  const bound = kind === 'MIN' ? request.travel.min : request.travel.max
  const boundLabel = kind === 'MIN' ? 'minimum' : 'maximum'
  return {
    kind,
    departureId: departureId ?? null,
    text: `${who} trip is ${leg.seconds} s, ${kind === 'MIN' ? 'below' : 'above'} the ${bound} s ${boundLabel}`,
  }
}

/** Local copy to avoid a circular import with lib/time. */
function formatOffsetInline(offset: number): string {
  return `${offset < 0 ? '−' : '+'}${Math.abs(offset)} s`
}
