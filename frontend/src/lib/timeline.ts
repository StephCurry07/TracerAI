/**
 * SVG geometry for the reconstruction timeline · FRONTEND.md §7.
 *
 * Pure functions only: the drawing component receives display-ready numbers.
 * Axis limits come from every desk event and every dock time corrected by the
 * *base* offsets, so inspecting an offset or applying a flash never rescales
 * the axis.
 */
import type { SolveRequest, SolveResult } from '@/api/contracts'
import { trySeconds } from './time'

export interface Domain {
  start: number
  end: number
}

/** Padding inside the plot area, leaving room for lane labels. */
export const PAD_X = 56

export function domainFor(
  request: SolveRequest,
  result: SolveResult | null,
): Domain {
  const offsets = new Set<number>(request.clock.offsets)
  result?.scenarios.forEach((scenario) => offsets.add(scenario.offset))
  const times: number[] = []
  for (const departure of request.departures) {
    const value = trySeconds(departure.time)
    if (value !== null) times.push(value)
  }
  for (const arrival of request.arrivals) {
    const value = trySeconds(arrival.time)
    if (value === null) continue
    for (const offset of offsets) times.push(value - offset)
  }
  if (times.length === 0) return { start: 0, end: 1 }
  return {
    start: Math.min(...times) - 2,
    end: Math.max(...times) + 2,
  }
}

export function xAt(
  time: number,
  domain: Domain,
  width: number,
  padding = PAD_X,
): number {
  const span = Math.max(1, domain.end - domain.start)
  return padding + ((width - 2 * padding) * (time - domain.start)) / span
}

const STEPS = [1, 2, 5, 10, 15, 30, 60]

/** Tick positions aligned to whole steps, fewer ticks on narrow screens. */
export function ticksFor(domain: Domain, maxTicks = 8): number[] {
  const span = domain.end - domain.start
  const step =
    STEPS.find((candidate) => span / candidate <= maxTicks) ??
    STEPS[STEPS.length - 1]
  const first = Math.ceil(domain.start / step) * step
  const ticks: number[] = []
  for (let tick = first; tick <= domain.end; tick += step) ticks.push(tick)
  return ticks
}

/** A cubic path from a desk marker down to a dock marker. */
export function routePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string {
  const dx = Math.max(24, Math.abs(x2 - x1) * 0.35)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1 + (y2 - y1) * 0.35}, ${x2 - dx} ${y1 + (y2 - y1) * 0.65}, ${x2} ${y2}`
}

/** Midpoint of the same cubic, for the duration label. */
export function routeMidpoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number } {
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
}

/**
 * Point on the same cubic used by `routePath`, so a duration label can sit on
 * the curve instead of at its bounding-box centre (which collides when two
 * assignments cross).
 */
export function routePointAt(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { x: number; y: number } {
  const dx = Math.max(24, Math.abs(x2 - x1) * 0.35)
  const c1x = x1 + dx
  const c1y = y1 + (y2 - y1) * 0.35
  const c2x = x2 - dx
  const c2y = y1 + (y2 - y1) * 0.65
  const mt = 1 - t
  const a = mt * mt * mt
  const b = 3 * mt * mt * t
  const c = 3 * mt * t * t
  const d = t * t * t
  return {
    x: a * x1 + b * c1x + c * c2x + d * x2,
    y: a * y1 + b * c1y + c * c2y + d * y2,
  }
}
