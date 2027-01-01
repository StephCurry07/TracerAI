/**
 * Deterministic explanation template · the client-side fallback required by
 * FRONTEND.md §6: "If explanations fail, present a concise template from the
 * current solve result."
 *
 * The backend will return the same claim shape (mode "template" or
 * "validated"). Every sentence here is derived from the solver response, so it
 * can never claim more than the solver decided.
 */
import type {
  ExplainClaim,
  SolveRequest,
  SolveResult,
} from '@/api/contracts'
import { feasibleOffsets, isFeasible, targetItemFor } from './scenarios'
import { formatOffset, formatOffsetRange } from './time'

export function fallbackClaims(
  request: SolveRequest,
  result: SolveResult,
): ExplainClaim[] {
  const claims: ExplainClaim[] = []
  const offsets = feasibleOffsets(result)
  const destination = request.target.destination
  const required = request.target.requiredItem

  // 1. What each surviving offset allows, grouped by the items it delivers, so
  //    +6 s and +7 s read as one statement instead of two.
  const groups: { offsets: number[]; items: string[] }[] = []
  for (const offset of offsets) {
    const items = new Set<string>()
    for (const scenario of result.scenarios) {
      if (scenario.offset !== offset || !isFeasible(scenario)) continue
      const item = targetItemFor(scenario, request)
      if (item) items.add(item)
    }
    const key = [...items].sort().join('|')
    const existing = groups.find(
      (group) => group.items.join('|') === key,
    )
    if (existing) existing.offsets.push(offset)
    else groups.push({ offsets: [offset], items: [...items].sort() })
  }
  if (groups.length > 0) {
    const parts = groups.map(
      (group) =>
        `at ${offsetPhrase(group.offsets)} ${orList(group.items)} can reach ${destination}`,
    )
    const joined = parts.join('; ')
    claims.push({
      text: `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`,
      evidenceIds: evidenceForOffsets(result, request),
    })
  }

  // 2. The assignment that the surviving scenarios agree on, if any.
  const survivingAssignments = new Set(
    result.scenarios
      .filter(isFeasible)
      .map((scenario) =>
        scenario.legs
          .map((leg) => `${leg.departureId}>${leg.arrivalId}`)
          .join('|'),
      ),
  )
  if (survivingAssignments.size === 1 && offsets.length > 0) {
    const sample = result.scenarios.find(isFeasible)
    if (sample) {
      const legs = sample.legs
        .map((leg) => `${leg.departureId}→${leg.arrivalId} takes ${leg.seconds} s`)
        .join(', ')
      claims.push({
        text: `One assignment survives: ${legs} at ${formatOffset(sample.offset)}.`,
        evidenceIds: [sample.legs[0]?.departureId, sample.legs[0]?.arrivalId].filter(
          (id): id is string => Boolean(id),
        ),
      })
    }
  }

  // 3. The decisive rejection, when a bound is what removes a route.
  const rejectedWithBound = result.scenarios
    .filter((scenario) => scenario.violations.some((v) => v !== 'CALIBRATION'))
    .sort((a, b) => a.offset - b.offset)[0]
  if (rejectedWithBound) {
    const violation = rejectedWithBound.violations.find(
      (candidate) => candidate !== 'CALIBRATION',
    )
    const departureId = violation?.split(':')[1]
    const leg = rejectedWithBound.legs.find(
      (candidate) => candidate.departureId === departureId,
    )
    if (departureId && leg) {
      const bound =
        violation?.startsWith('MIN') ? request.travel.min : request.travel.max
      const word = violation?.startsWith('MIN') ? 'below' : 'above'
      claims.push({
        text: `At ${formatOffset(rejectedWithBound.offset)} the ${departureId} trip takes ${leg.seconds} s, ${word} the ${bound} s bound.`,
        evidenceIds: [departureId, request.travel.id],
      })
    }
  }

  // 4. The next observation, only where the contract can justify one.
  if (result.status === 'VERIFIED') {
    claims.push({
      text: `No further evidence is needed for identity: every surviving scenario delivers the ${required} to ${destination}.`,
      evidenceIds: [],
    })
  } else if (result.status === 'MISROUTED') {
    claims.push({
      text: `Every surviving scenario delivers ${result.possibleItems.map((item) => `the ${item}`).join(' or ')} to ${destination}, never the required ${required}.`,
      evidenceIds: [],
    })
  } else if (result.status === 'INCONSISTENT') {
    claims.push({
      text: 'Every enumerated offset breaks a bound. Check the recorded times, the clock calibration and the travel window before trusting any conclusion.',
      evidenceIds: [request.travel.id, request.clock.id],
    })
  } else if (result.resolvingOffsets.length > 0) {
    const first = result.resolvingOffsets[0]
    const items = new Set<string>()
    for (const scenario of result.scenarios) {
      if (scenario.offset !== first || !isFeasible(scenario)) continue
      const item = targetItemFor(scenario, request)
      if (item) items.add(item)
    }
    claims.push({
      text: `Check whether B is at least ${first} s ahead. At ${formatOffsetRange(result.resolvingOffsets)} only ${[...items].map((item) => `the ${item}`).join(' or ')} can reach ${destination}.`,
      evidenceIds: [request.clock.id],
    })
  } else {
    claims.push({
      text: `No allowed offset settles identity. Ask for a direct view of the loaded case marking, not another clock reading.`,
      evidenceIds: [request.clock.id],
    })
  }

  // 5. Testimony, always as an annotation.
  if (request.witness) {
    const matching = result.scenarios.filter(
      (scenario) => scenario.witnessMatch === true && isFeasible(scenario),
    )
    claims.push({
      text:
        matching.length > 0
          ? `The testimony matches ${matching.length} feasible scenario${matching.length === 1 ? '' : 's'}${matching[0] ? ` (${formatOffset(matching[0].offset)})` : ''}; it annotates the route and never makes one feasible.`
          : 'The testimony matches no feasible scenario; it is shown but changes nothing.',
      evidenceIds: [request.witness.id],
    })
  }

  return claims
}

function evidenceForOffsets(
  result: SolveResult,
  request: SolveRequest,
): string[] {
  const ids = new Set<string>()
  for (const scenario of result.scenarios) {
    if (!isFeasible(scenario)) continue
    for (const leg of scenario.legs) {
      ids.add(leg.departureId)
      ids.add(leg.arrivalId)
    }
  }
  ids.add(request.travel.id)
  ids.add(request.clock.id)
  return [...ids].sort()
}

/** "the mixer or the projector" — the same wording the backend template uses. */
function orList(items: readonly string[]): string {
  const named = items.map((item) => `the ${item}`)
  if (named.length === 0) return 'nothing'
  if (named.length === 1) return named[0]
  if (named.length === 2) return `${named[0]} or ${named[1]}`
  return `${named.slice(0, -1).join(', ')} or ${named[named.length - 1]}`
}

/**
 * Mirrors the backend's offset phrasing so sample replay and live explanations
 * read the same: "+5 s", "+6 s and +7 s", "+5 s to +7 s".
 */
function offsetPhrase(offsets: readonly number[]): string {
  const ordered = [...offsets].sort((a, b) => a - b)
  if (ordered.length === 0) return 'no offset'
  if (ordered.length === 1) return formatOffset(ordered[0])
  const contiguous = ordered.every(
    (value, index) => index === 0 || value === ordered[index - 1] + 1,
  )
  if (contiguous && ordered.length > 2) {
    return `${formatOffset(ordered[0])} to ${formatOffset(ordered[ordered.length - 1])}`
  }
  if (ordered.length === 2) {
    return `${formatOffset(ordered[0])} and ${formatOffset(ordered[1])}`
  }
  const head = ordered.slice(0, -1).map(formatOffset).join(', ')
  return `${head} and ${formatOffset(ordered[ordered.length - 1])}`
}
