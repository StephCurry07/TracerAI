/**
 * Minimum-evidence discovery, expressed as one question the operator can act on
 * (PRD step 4, FRONTEND.md §9). Shared by the answer card and the reasoning
 * panel so both views always propose the same test.
 *
 * Only offsets that can still settle identity are proposed, and no claim is
 * made about waiting being worthwhile: the brief gives no cost or deadline.
 */
import type { SolveRequest, SolveResult } from '@/api/contracts'
import { feasibleOffsets, isFeasible, targetItemFor } from './scenarios'
import { formatOffset } from './time'

export interface NextObservation {
  question: string
  answer: string | null
}

export function nextObservation(
  request: SolveRequest,
  result: SolveResult,
): NextObservation {
  const offsets = feasibleOffsets(result)

  if (offsets.length === 0) {
    return {
      question: 'No route fits. Which input is most likely wrong?',
      answer:
        'Check a recorded timestamp, the clock offset range or the travel window. Removing evidence can also restore routes.',
    }
  }

  if (result.status === 'VERIFIED') {
    return {
      question: 'No further evidence is needed for identity.',
      answer: request.calibration?.timeA
        ? 'The exact flash fixes the travel times shown on the surviving route.'
        : 'Precise travel times are still unknown; the identity verdict does not depend on them.',
    }
  }

  if (result.status === 'MISROUTED') {
    return {
      question: `Can the ${request.target.destination} van be stopped before dispatch?`,
      answer: `The surviving route delivers ${result.possibleItems.map((item) => `the ${item}`).join(' or ')} instead of the required ${request.target.requiredItem}.`,
    }
  }

  if (result.resolvingOffsets.length > 0) {
    const first = result.resolvingOffsets[0]
    const below = offsets.filter((offset) => offset < first)
    const itemsBelow = new Set<string>()
    const itemsAt = new Set<string>()
    for (const scenario of result.scenarios) {
      if (!isFeasible(scenario)) continue
      const item = targetItemFor(scenario, request)
      if (!item) continue
      if (scenario.offset >= first) itemsAt.add(item)
      else itemsBelow.add(item)
    }
    return {
      question: `Is B at least ${first} s ahead of A?`,
      answer: [
        `Yes → only ${[...itemsAt].map((item) => `the ${item}`).join(' or ')} can reach ${request.target.destination}.`,
        below.length > 0
          ? `No, still ${below.map(formatOffset).join(', ')} → ${[...itemsBelow].map((item) => `the ${item}`).join(' or ')} remains possible, so calibration alone does not settle it. Ask for a clear view of the loaded case marking.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    }
  }

  return {
    question: 'Which direct evidence would establish identity?',
    answer: `Every allowed offset keeps more than one delivery possible. Ask for a view of the loaded case marking at ${request.target.destination}; no clock reading resolves this.`,
  }
}
