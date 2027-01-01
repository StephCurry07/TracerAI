/**
 * Required-input check for the INCOMPLETE state (TECHNICAL_ARCHITECTURE.md,
 * "Return HTTP 422 ... The UI shows INCOMPLETE before submitting incomplete
 * data"). An unreadable timestamp or an unresolved inventory mapping blocks a
 * verdict; a null dock marking never does — it is the expected reading.
 */
import type { SolveRequest } from '@/api/contracts'
import { seconds } from './time'

export interface MissingField {
  /** Dotted path, matching the backend's 422 `loc` shape. */
  field: string
  message: string
  evidenceId: string | null
}

function isClock(value: string): boolean {
  try {
    seconds(value)
    return true
  } catch {
    return false
  }
}

export function missingRequired(request: SolveRequest): MissingField[] {
  const missing: MissingField[] = []

  for (const departure of request.departures) {
    if (!isClock(departure.time)) {
      missing.push({
        field: `departures.${departure.id}.time`,
        message: `${departure.id}: check the desk timestamp — it needs review`,
        evidenceId: departure.id,
      })
    }
    if (!departure.marking) {
      missing.push({
        field: `departures.${departure.id}.marking`,
        message: `${departure.id}: confirm the visible sticker marking`,
        evidenceId: departure.id,
      })
    }
    if (!departure.item) {
      missing.push({
        field: `departures.${departure.id}.item`,
        message: `${departure.id}: confirm which item the sticker belongs to`,
        evidenceId: departure.id,
      })
    }
  }

  for (const arrival of request.arrivals) {
    if (!isClock(arrival.time)) {
      missing.push({
        field: `arrivals.${arrival.id}.time`,
        message: `${arrival.id}: check the loading timestamp — it needs review`,
        evidenceId: arrival.id,
      })
    }
    if (!arrival.destination) {
      missing.push({
        field: `arrivals.${arrival.id}.destination`,
        message: `${arrival.id}: confirm the destination label`,
        evidenceId: arrival.id,
      })
    }
  }

  if (request.departures.length === 0 || request.arrivals.length === 0) {
    missing.push({
      field: 'observations',
      message: 'Both a desk departure and a loading arrival are required',
      evidenceId: null,
    })
  }

  if (
    !request.departures.some(
      (departure) => departure.item === request.target.requiredItem,
    )
  ) {
    missing.push({
      field: 'target.requiredItem',
      message: `No departure carries "${request.target.requiredItem}"`,
      evidenceId: null,
    })
  }

  if (
    !request.arrivals.some(
      (arrival) => arrival.destination === request.target.destination,
    )
  ) {
    missing.push({
      field: 'target.destination',
      message: `No arrival record uses "${request.target.destination}"`,
      evidenceId: null,
    })
  }

  if (!(request.travel.min <= request.travel.max)) {
    missing.push({
      field: 'travel',
      message: 'The minimum bound is above the maximum bound',
      evidenceId: request.travel.id,
    })
  }

  if (request.clock.offsets.length === 0) {
    missing.push({
      field: 'clock',
      message: 'At least one clock offset is required',
      evidenceId: request.clock.id,
    })
  }

  return missing
}
