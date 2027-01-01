/**
 * Verdict presentation · FRONTEND.md §9.
 *
 * Every sentence is derived from the solver's response and the reviewed
 * target. No verdict is hardcoded per venue, and no probability language is
 * used anywhere: the contract states that no priors are given.
 */
import type {
  DisplayStatus,
  SolveRequest,
  SolveResult,
} from '@/api/contracts'
import { formatOffset, formatOffsetRange } from './time'
import { feasibleOffsets } from './scenarios'

export type Tone =
  | 'neutral'
  | 'verified'
  | 'uncertain'
  | 'rejected'
  | 'conflict'
  | 'muted'
  | 'accent'

export const STATUS_TONE: Record<DisplayStatus, Tone> = {
  VERIFIED: 'verified',
  INCONCLUSIVE: 'uncertain',
  MISROUTED: 'rejected',
  INCONSISTENT: 'conflict',
  INCOMPLETE: 'muted',
}

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  VERIFIED: 'Verified',
  INCONCLUSIVE: 'Inconclusive',
  MISROUTED: 'Misrouted',
  INCONSISTENT: 'Inconsistent',
  INCOMPLETE: 'Incomplete',
}

export function titleCase(value: string): string {
  if (!value) return value
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/** "mixer, projector" -> "the mixer or the projector" */
export function listItems(items: readonly string[]): string {
  const named = items.map((item) => `the ${item}`)
  if (named.length === 0) return 'a case'
  if (named.length === 1) return named[0]
  if (named.length === 2) return `${named[0]} or ${named[1]}`
  return `${named.slice(0, -1).join(', ')} or ${named[named.length - 1]}`
}

export interface DecisionCopy {
  /** The state sentence, above the fold. */
  title: string
  /** The action the operator should take now. */
  action: string
  /** Label for the secondary button that opens the reasoning. */
  secondary: string
}

export function decisionCopy(
  status: DisplayStatus,
  request: SolveRequest,
  result: SolveResult | null,
): DecisionCopy {
  const destination = request.target.destination
  const required = request.target.requiredItem
  const items = result?.possibleItems ?? []
  const firstFeasible = result
    ? [...result.scenarios]
        .filter((scenario) => scenario.violations.length === 0)
        .map((scenario) => scenario.offset)
        .sort((a, b) => a - b)[0]
    : undefined

  switch (status) {
    case 'VERIFIED':
      return {
        title: `${titleCase(required)} confirmed in the ${destination} van.`,
        action: 'Do not recall.',
        secondary: 'Show calculation',
      }
    case 'MISROUTED':
      return {
        title: `The ${destination} van has ${listItems(items)}.`,
        action: 'Recall the van.',
        secondary: 'Show rejected alternative',
      }
    case 'INCONCLUSIVE':
      return {
        title: `${items.length > 1 ? 'Either ' : ''}${listItems(items)} could be in the ${destination} van.`,
        action: 'Hold the recall until the identity is settled.',
        secondary:
          firstFeasible !== undefined
            ? `Inspect ${formatOffset(firstFeasible)}`
            : 'Inspect the first offset',
      }
    case 'INCONSISTENT':
      return {
        title: 'No route fits the current evidence.',
        action: 'Check timestamps, clock calibration and travel bounds.',
        secondary: 'Review constraints',
      }
    case 'INCOMPLETE':
    default:
      return {
        title: 'A required observation needs review.',
        action: 'Confirm the flagged field before any advice appears.',
        secondary: 'Review field',
      }
  }
}

/**
 * The solver verdict, or INCOMPLETE when a required field is still unreviewed.
 * The UI never re-derives a verdict from a selected row; it only reports what
 * the backend decided.
 */
export function deriveStatus(
  request: SolveRequest,
  result: SolveResult | null,
  missingCount: number,
): DisplayStatus {
  if (missingCount > 0) return 'INCOMPLETE'
  if (!request.departures.length || !request.arrivals.length) return 'INCOMPLETE'
  return result?.status ?? 'INCOMPLETE'
}

/** One line of scale, e.g. "4 of 6 scenarios survive · 2 assignments · +5 s to +7 s". */
export function scaleLine(result: SolveResult | null): string {
  if (!result) return 'Not solved yet'
  const offsets = feasibleOffsets(result)
  const scenarios = `${result.feasibleCount} of ${result.scenarios.length} ${
    result.scenarios.length === 1 ? 'scenario' : 'scenarios'
  } ${result.feasibleCount === 1 ? 'survives' : 'survive'}`
  const assignments = `${result.assignmentCount} ${
    result.assignmentCount === 1 ? 'assignment' : 'assignments'
  }`
  const clock =
    offsets.length > 0 ? formatOffsetRange(offsets) : 'no feasible offset'
  return `${scenarios} · ${assignments} · ${clock}`
}
