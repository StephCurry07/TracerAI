/**
 * Time helpers · FRONTEND.md §7.
 * Everything is whole seconds from midnight on the same day; the backend
 * rejects midnight crossings for review, so the UI only formats them.
 */

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/

/** "16:02:10" -> 57730. Throws on malformed input. */
export function seconds(time: string): number {
  if (!TIME_PATTERN.test(time)) {
    throw new Error(`Expected HH:MM:SS, got "${time}"`)
  }
  const [h, m, s] = time.split(':').map(Number)
  return h * 3600 + m * 60 + s
}

/** True when the value is a valid HH:MM:SS clock string. */
export function isClockTime(value: string): boolean {
  try {
    seconds(value)
    return true
  } catch {
    return false
  }
}

/** Like `seconds`, but returns null for an unreviewed or malformed time. */
export function trySeconds(value: string): number | null {
  try {
    return seconds(value)
  } catch {
    return null
  }
}

/** 57730 -> "16:02:10". Wraps past midnight; never used for arithmetic. */
export function clock(totalSeconds: number): string {
  const wrapped = ((Math.round(totalSeconds) % 86400) + 86400) % 86400
  const h = Math.floor(wrapped / 3600)
  const m = Math.floor((wrapped % 3600) / 60)
  const s = wrapped % 60
  return [h, m, s].map((part) => String(part).padStart(2, '0')).join(':')
}

/** A recorded dock time corrected by the inspected offset; "—" if unreviewed. */
export function corrected(time: string, offset: number): string {
  const value = trySeconds(time)
  return value === null ? '—' : clock(value - offset)
}

/** +5 -> "+5 s", -3 -> "−3 s" (true minus, readable on a projector). */
export function formatOffset(offset: number): string {
  const sign = offset < 0 ? '−' : '+'
  return `${sign}${Math.abs(offset)} s`
}

/** 4 -> "4 s". */
export function formatDuration(value: number): string {
  return `${value} s`
}

/** [5,6,7] -> "+5 to +7 s"; gaps are preserved as "+5 s, +7 s". */
export function formatOffsetRange(offsets: readonly number[]): string {
  if (offsets.length === 0) return 'none'
  const sorted = [...offsets].sort((a, b) => a - b)
  const contiguous = sorted.every(
    (offset, index) => index === 0 || offset === sorted[index - 1] + 1,
  )
  if (sorted.length === 1) return formatOffset(sorted[0])
  if (contiguous) {
    return `${formatOffset(sorted[0])} to ${formatOffset(sorted[sorted.length - 1])}`
  }
  return sorted.map(formatOffset).join(', ')
}
