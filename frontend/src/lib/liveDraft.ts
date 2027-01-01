/**
 * Pure helpers for the live upload -> extraction -> review flow.
 *
 * The intake sheet owns files; these functions turn manifest roles into stable
 * evidence IDs, turn `/api/extract` observations into a reviewable snapshot,
 * and build the blank manual-entry snapshot when extraction is unavailable.
 * Nothing here guesses an unreadable value or infers identity from a
 * destination.
 */
import type {
  EvidenceRole,
  ExtractResponse,
  ManifestEntry,
  Observation,
  SolveRequest,
  Witness,
} from '@/api/contracts'

export interface LiveSource {
  id: string
  filename: string
  role: EvidenceRole
  url: string
}

export const ROLE_LABEL: Record<EvidenceRole, string> = {
  desk: 'Desk camera',
  dock: 'Loading camera',
  flashA: 'Flash A',
  flashB: 'Flash B',
}

/** Reserved IDs keep the derived records from colliding with uploaded ones. */
export const TRAVEL_ID = 'E05'
export const CLOCK_ID = 'E06'
export const WITNESS_ID = 'E07'
export const CALIBRATION_ID = 'E08'

const ROLE_IDS: Record<EvidenceRole, readonly string[]> = {
  desk: ['E01', 'E02'],
  dock: ['E03', 'E04'],
  flashA: ['E08'],
  flashB: ['E09'],
}

export function suggestRole(filename: string, index: number): EvidenceRole {
  const lower = filename.toLowerCase()
  if (/flash[_\s-]*a/.test(lower)) return 'flashA'
  if (/flash[_\s-]*b/.test(lower)) return 'flashB'
  if (/^(a\d|desk)/.test(lower)) return 'desk'
  if (/^(b\d|dock)/.test(lower)) return 'dock'
  const fallback: EvidenceRole[] = [
    'desk',
    'desk',
    'dock',
    'dock',
    'flashA',
    'flashB',
  ]
  return fallback[index] ?? 'desk'
}

/**
 * Validate role counts and assign stable IDs in upload order. IDs follow the
 * role slots (E01/E02 desk, E03/E04 dock, E08 flashA, E09 flashB) so the
 * manifest and extraction response always line up by ID.
 */
export function assignManifestEntries(
  files: readonly { file: File; role: EvidenceRole }[],
): { entries: ManifestEntry[]; error: string | null } {
  const counts: Record<EvidenceRole, number> = {
    desk: 0,
    dock: 0,
    flashA: 0,
    flashB: 0,
  }
  for (const item of files) counts[item.role] += 1

  if (counts.desk !== 2 || counts.dock !== 2) {
    return {
      entries: [],
      error: `Assign exactly two desk stills and two dock stills (currently ${counts.desk} desk, ${counts.dock} dock).`,
    }
  }
  if (counts.flashA > 1 || counts.flashB > 1) {
    return {
      entries: [],
      error: 'Use at most one flashA frame and one flashB frame.',
    }
  }

  const seen: Record<EvidenceRole, number> = {
    desk: 0,
    dock: 0,
    flashA: 0,
    flashB: 0,
  }
  const entries = files.map(({ role }) => {
    const index = seen[role]
    seen[role] += 1
    return { id: ROLE_IDS[role][index], role }
  })
  return { entries, error: null }
}

export function defaultEntries(): ManifestEntry[] {
  return [
    { id: 'E01', role: 'desk' },
    { id: 'E02', role: 'desk' },
    { id: 'E03', role: 'dock' },
    { id: 'E04', role: 'dock' },
  ]
}

export function buildSources(
  files: readonly { file: File; entry: ManifestEntry }[],
): Record<string, LiveSource> {
  const sources: Record<string, LiveSource> = {}
  for (const { file, entry } of files) {
    sources[entry.id] = {
      id: entry.id,
      filename: file.name,
      role: entry.role,
      url: URL.createObjectURL(file),
    }
  }
  return sources
}

function witnessFromText(text: string): Witness | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  return { id: WITNESS_ID, text: trimmed, marking: null, destination: null }
}

function observationsForRole(
  entries: readonly ManifestEntry[],
  response: ExtractResponse,
  role: EvidenceRole,
): Observation[] {
  const byId = new Map(response.observations.map((obs) => [obs.id, obs]))
  return entries
    .filter((entry) => entry.role === role)
    .map(
      (entry) =>
        byId.get(entry.id) ?? {
          id: entry.id,
          role,
          time: null,
          marking: null,
          destination: null,
          needsReview: true,
        },
    )
}

/** Turn an extraction response into the reviewable snapshot. */
export function buildDraftFromExtraction(
  response: ExtractResponse,
  entries: readonly ManifestEntry[],
  witnessText: string,
): SolveRequest {
  const departures = observationsForRole(entries, response, 'desk').map(
    (obs) => ({
      id: obs.id,
      time: obs.time ?? '',
      marking: obs.marking ?? '',
      item: '',
    }),
  )
  const arrivals = observationsForRole(entries, response, 'dock').map(
    (obs) => ({
      id: obs.id,
      time: obs.time ?? '',
      destination: obs.destination ?? '',
      marking: null,
    }),
  )
  const responseWitness = response.witness
  const witness: Witness | null =
    responseWitness && responseWitness.text.trim().length > 0
      ? {
          id: responseWitness.id || WITNESS_ID,
          text: responseWitness.text,
          marking: responseWitness.marking,
          destination: responseWitness.destination,
        }
      : witnessFromText(witnessText)

  return {
    departures,
    arrivals,
    target: {
      destination: arrivals[0]?.destination ?? '',
      requiredItem: '',
    },
    travel: { id: TRAVEL_ID, min: 4, max: 11 },
    clock: { id: CLOCK_ID, offsets: [5, 6, 7] },
    calibration: null,
    witness,
  }
}

/** Blank manual-entry snapshot with stable IDs and default bounds. */
export function buildManualDraft(
  entries: readonly ManifestEntry[],
  witnessText: string,
): SolveRequest {
  const departures = entries
    .filter((entry) => entry.role === 'desk')
    .map((entry) => ({ id: entry.id, time: '', marking: '', item: '' }))
  const arrivals = entries
    .filter((entry) => entry.role === 'dock')
    .map((entry) => ({
      id: entry.id,
      time: '',
      destination: '',
      marking: null,
    }))

  return {
    departures,
    arrivals,
    target: { destination: '', requiredItem: '' },
    travel: { id: TRAVEL_ID, min: 4, max: 11 },
    clock: { id: CLOCK_ID, offsets: [5, 6, 7] },
    calibration: null,
    witness: witnessFromText(witnessText),
  }
}

/** "6, 7" -> [6, 7]; null when empty, non-integer or repeated. */
export function parseOffsetList(text: string): number[] | null {
  const parts = text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  if (parts.length === 0) return null
  const values = parts.map(Number)
  if (values.some((value) => !Number.isInteger(value))) return null
  if (new Set(values).size !== values.length) return null
  return [...values].sort((a, b) => a - b)
}

export function flashTimesFromExtraction(
  extraction: ExtractResponse | null,
): { timeA: string; timeB: string } {
  const find = (role: EvidenceRole) =>
    extraction?.observations.find((obs) => obs.role === role)?.time ?? ''
  return { timeA: find('flashA'), timeB: find('flashB') }
}
