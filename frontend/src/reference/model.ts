import type {
  Arrival,
  Calibration,
  Clock,
  Departure,
  EvidenceRole,
  ManifestEntry,
  Scenario,
  SolveRequest,
  SolveResult,
  Target,
  Travel,
  Witness,
} from '@/api/contracts'

export type CalMode = 'none' | 'blur' | 'exact'
export type VenueKey = 'venue1' | 'venue2' | 'live'
export type ExtractionMode = 'live' | 'cached' | 'manual'

export interface CaseData {
  key: VenueKey
  name: string
  note: string
  departures: Departure[]
  arrivals: Arrival[]
  target: Target
  travel: Travel
  clock: Clock
  witness: Witness | null
  blur: Calibration
  exact: Calibration
  start: CalMode
  images: Record<string, string>
  source: 'sample' | 'live'
  extractionMode: ExtractionMode | null
}

export interface Sim {
  offs: number[]
  min: number
  max: number
}

export interface ViewState {
  key: VenueKey
  base: CaseData
  cal: CalMode
  wit: boolean
  sim: Sim | null
  k: number
  o: number
  rev: number
}

export interface FullSolveResult
  extends Omit<SolveResult, 'status'> {
  status: SolveResult['status'] | 'INCOMPLETE'
  total: number
}

export interface MissingField {
  field: string
  message: string
  evidenceId: string | null
  focus: string
  headline: string
}

export const N = '\u00a0'
export const SAMPLE_KEYS = ['venue1', 'venue2'] as const

const stills = (ids: readonly string[]): Record<string, string> =>
  Object.fromEntries(ids.map((id) => [id, `/stills/${id}.webp`]))

export const VENUES: Record<'venue1' | 'venue2', CaseData> = {
  venue1: {
    key: 'venue1',
    name: 'Venue 1',
    note: 'HackOrbit brief',
    departures: [
      { id: 'E01', time: '16:02:10', marking: 'circle', item: 'projector' },
      { id: 'E02', time: '16:02:14', marking: 'stripes', item: 'mixer' },
    ],
    arrivals: [
      { id: 'E03', time: '16:02:23', destination: 'north', marking: null },
      { id: 'E04', time: '16:02:26', destination: 'south', marking: null },
    ],
    target: { destination: 'north', requiredItem: 'projector' },
    travel: { id: 'E05', min: 4, max: 11 },
    clock: { id: 'E06', offsets: [5, 6, 7] },
    witness: {
      id: 'E07',
      text: 'I think the stripes went north.',
      marking: 'stripes',
      destination: 'north',
    },
    blur: { id: 'E08', offsets: [6, 7] },
    exact: { id: 'E08', offsets: [7], timeA: '16:03:00', timeB: '16:03:07' },
    start: 'none',
    images: stills(['E01', 'E02', 'E03', 'E04']),
    source: 'sample',
    extractionMode: null,
  },
  venue2: {
    key: 'venue2',
    name: 'Venue 2',
    note: 'Synthetic',
    departures: [
      { id: 'E01', time: '18:40:10', marking: 'star', item: 'mixer' },
      { id: 'E02', time: '18:40:14', marking: 'triangle', item: 'projector' },
    ],
    arrivals: [
      { id: 'E03', time: '18:40:23', destination: 'east', marking: null },
      { id: 'E04', time: '18:40:26', destination: 'west', marking: null },
    ],
    target: { destination: 'east', requiredItem: 'projector' },
    travel: { id: 'E05', min: 4, max: 11 },
    clock: { id: 'E06', offsets: [5, 6, 7] },
    witness: null,
    blur: { id: 'E08', offsets: [6, 7] },
    exact: { id: 'E08', offsets: [7], timeA: '18:41:00', timeB: '18:41:07' },
    start: 'exact',
    images: {},
    source: 'sample',
    extractionMode: null,
  },
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function cloneVenue(key: 'venue1' | 'venue2'): CaseData {
  return clone(VENUES[key])
}

export function calibrationAvailable(base: CaseData, mode: CalMode): boolean {
  if (mode === 'none') return true
  if (mode === 'blur') return base.blur.offsets.length > 0
  return (
    base.exact.offsets.length === 1 &&
    Boolean(base.exact.timeA) &&
    Boolean(base.exact.timeB)
  )
}

export function createView(
  key: VenueKey,
  base: CaseData,
  opts?: { start?: CalMode; k?: number; o?: number },
): ViewState {
  const requested = opts?.start ?? base.start
  const cal = calibrationAvailable(base, requested) ? requested : 'none'
  const firstOffset = base.clock.offsets[0] ?? 5
  const defaultK = key === 'venue1' ? 1 : 0
  const defaultO = key === 'venue1' ? 5 : key === 'venue2' ? 7 : firstOffset
  const o =
    opts?.o ??
    (base.clock.offsets.includes(defaultO) ? defaultO : firstOffset)
  return {
    key,
    base,
    cal,
    wit: false,
    sim: null,
    k: opts?.k ?? defaultK,
    o,
    rev: 1,
  }
}

export function lim(s: ViewState): Sim {
  return (
    s.sim ?? {
      offs: [...s.base.clock.offsets],
      min: s.base.travel.min,
      max: s.base.travel.max,
    }
  )
}

export function serializeView(s: ViewState): string {
  return JSON.stringify({
    key: s.key,
    base: s.base,
    cal: s.cal,
    wit: s.wit,
    sim: s.sim,
    k: s.k,
    o: s.o,
  })
}

export function buildRequest(
  s: ViewState,
  opts?: { offsets?: number[] },
): SolveRequest {
  const base = s.base
  const l = lim(s)
  const offsets = opts?.offsets ?? base.clock.offsets
  let calibration: Calibration | null = null
  if (s.cal === 'blur' && base.blur.offsets.length > 0) {
    calibration = { id: base.blur.id, offsets: [...base.blur.offsets] }
  } else if (
    s.cal === 'exact' &&
    base.exact.offsets.length === 1 &&
    base.exact.timeA &&
    base.exact.timeB
  ) {
    calibration = {
      id: base.exact.id,
      offsets: [...base.exact.offsets],
      timeA: base.exact.timeA,
      timeB: base.exact.timeB,
    }
  }
  const witness =
    s.wit && base.witness && base.witness.text.trim().length > 0
      ? {
          id: base.witness.id,
          text: base.witness.text,
          marking: base.witness.marking || null,
          destination: base.witness.destination || null,
        }
      : null
  return {
    departures: base.departures.map((d) => ({
      id: d.id,
      time: d.time,
      marking: d.marking,
      item: d.item,
    })),
    arrivals: base.arrivals.map((a) => ({
      id: a.id,
      time: a.time,
      destination: a.destination,
      marking: null,
    })),
    target: { ...base.target },
    travel: { id: base.travel.id, min: l.min, max: l.max },
    clock: {
      id: base.clock.id,
      offsets: [...offsets].sort((a, b) => a - b),
    },
    calibration,
    witness,
  }
}

export const C = (s: string | null | undefined): string =>
  s ? s[0].toUpperCase() + s.slice(1) : ''

export const goodTime = (t: string | null | undefined): boolean =>
  typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t)

export const sec = (t: string): number => {
  const [h, m, s] = t.split(':').map(Number)
  return h * 3600 + m * 60 + s
}

export const hms = (n: number): string => {
  const total = ((Math.trunc(n) % 86400) + 86400) % 86400
  return [
    Math.trunc(total / 3600),
    Math.trunc(total / 60) % 60,
    total % 60,
  ]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')
}

export const nv = (s: string): string =>
  s.replace(/(\d) s\b/g, `$1${N}s`)

export const van = (a: Arrival): string => `${a.destination} van`
export const van0 = (r: Departure | Arrival): string =>
  'destination' in r ? van(r) : `${r.item || r.marking || 'desk'} still`

export const parseOffsetList = (text: string): number[] | null => {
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

export function missingBaseFields(base: CaseData): MissingField[] {
  const missing: MissingField[] = []

  if (base.departures.length !== 2 || base.arrivals.length !== 2) {
    missing.push({
      field: 'observations',
      message: 'A solve needs exactly two desk departures and two dock arrivals.',
      evidenceId: null,
      focus: 'rf',
      headline: 'Upload two desk stills and two dock stills.',
    })
  }

  for (const departure of base.departures) {
    if (!goodTime(departure.time)) {
      missing.push({
        field: `departures.${departure.id}.time`,
        message: `${departure.id}: check the desk timestamp — it needs review`,
        evidenceId: departure.id,
        focus: `t${departure.id}`,
        headline: `The ${departure.item || departure.marking || 'desk'} still needs a time.`,
      })
    }
    if (!departure.marking.trim()) {
      missing.push({
        field: `departures.${departure.id}.marking`,
        message: `${departure.id}: confirm the visible sticker marking`,
        evidenceId: departure.id,
        focus: `m${departure.id}`,
        headline: `Confirm the sticker marking on ${departure.id}.`,
      })
    }
    if (!departure.item.trim()) {
      missing.push({
        field: `departures.${departure.id}.item`,
        message: `${departure.id}: confirm which item the sticker belongs to`,
        evidenceId: departure.id,
        focus: `i${departure.id}`,
        headline: `Confirm which item the ${departure.marking || 'desk'} sticker belongs to.`,
      })
    }
  }

  for (const arrival of base.arrivals) {
    if (!goodTime(arrival.time)) {
      missing.push({
        field: `arrivals.${arrival.id}.time`,
        message: `${arrival.id}: check the loading timestamp — it needs review`,
        evidenceId: arrival.id,
        focus: `t${arrival.id}`,
        headline: `The ${arrival.destination ? `${arrival.destination} van` : 'loading dock'} still needs a time.`,
      })
    }
    if (!arrival.destination.trim()) {
      missing.push({
        field: `arrivals.${arrival.id}.destination`,
        message: `${arrival.id}: confirm the destination label`,
        evidenceId: arrival.id,
        focus: `dest-${arrival.id}`,
        headline: `Confirm the destination for ${arrival.id}.`,
      })
    }
  }

  const itemValues = base.departures
    .map((departure) => departure.item.trim())
    .filter(Boolean)
  if (itemValues.length !== new Set(itemValues).size) {
    const duplicate = base.departures.find(
      (departure, index) =>
        departure.item.trim() &&
        base.departures.findIndex(
          (other) => other.item.trim() === departure.item.trim(),
        ) !== index,
    )
    missing.push({
      field: 'departures.items',
      message: 'Each departure needs a unique inventory item.',
      evidenceId: duplicate?.id ?? null,
      focus: duplicate ? `i${duplicate.id}` : 'iE02',
      headline: 'Each departure needs a unique inventory item.',
    })
  }

  const destinationValues = base.arrivals
    .map((arrival) => arrival.destination.trim())
    .filter(Boolean)
  if (destinationValues.length !== new Set(destinationValues).size) {
    const duplicate = base.arrivals.find(
      (arrival, index) =>
        arrival.destination.trim() &&
        base.arrivals.findIndex(
          (other) => other.destination.trim() === arrival.destination.trim(),
        ) !== index,
    )
    missing.push({
      field: 'arrivals.destinations',
      message: 'Arrivals need distinct destinations.',
      evidenceId: duplicate?.id ?? null,
      focus: duplicate ? `dest-${duplicate.id}` : 'dest-E04',
      headline: 'Arrivals need distinct destinations.',
    })
  }

  if (
    base.departures.length > 0 &&
    base.arrivals.length > 0 &&
    base.departures.every((d) => goodTime(d.time)) &&
    base.arrivals.every((a) => goodTime(a.time))
  ) {
    const latestDeparture = Math.max(
      ...base.departures.map((departure) => sec(departure.time)),
    )
    const earliestArrival = Math.min(
      ...base.arrivals.map((arrival) => sec(arrival.time)),
    )
    if (earliestArrival < latestDeparture) {
      const firstArrival = base.arrivals[0]
      missing.push({
        field: 'arrivals.order',
        message:
          'Arrivals must follow every departure on the same day; midnight crossings need review.',
        evidenceId: firstArrival?.id ?? null,
        focus: firstArrival ? `t${firstArrival.id}` : 'rf',
        headline: 'Arrivals must follow every departure on the same day.',
      })
    }
  }

  const destination = base.target.destination.trim()
  if (!destination) {
    missing.push({
      field: 'target.destination',
      message: 'Set the required destination.',
      evidenceId: null,
      focus: 'target-destination',
      headline: 'Set the required destination.',
    })
  } else if (
    !base.arrivals.some((arrival) => arrival.destination.trim() === destination)
  ) {
    missing.push({
      field: 'target.destination',
      message: `No arrival record uses "${destination}".`,
      evidenceId: null,
      focus: 'target-destination',
      headline: `Set a destination that matches an arrival (${destination} does not).`,
    })
  }

  const requiredItem = base.target.requiredItem.trim()
  if (!requiredItem) {
    missing.push({
      field: 'target.requiredItem',
      message: `Set the required item for the ${destination ? `${destination} van` : 'target'}.`,
      evidenceId: null,
      focus: 'target-item',
      headline: `Set the required item for the ${destination ? `${destination} van` : 'target'}.`,
    })
  } else if (
    !base.departures.some((departure) => departure.item.trim() === requiredItem)
  ) {
    missing.push({
      field: 'target.requiredItem',
      message: `No departure carries "${requiredItem}".`,
      evidenceId: null,
      focus: 'target-item',
      headline: `No departure carries "${requiredItem}".`,
    })
  }

  if (
    !Number.isInteger(base.travel.min) ||
    !Number.isInteger(base.travel.max) ||
    base.travel.min < 0 ||
    base.travel.max < base.travel.min
  ) {
    missing.push({
      field: 'travel',
      message: 'Bounds must be whole seconds with 0 ≤ min ≤ max.',
      evidenceId: base.travel.id,
      focus: 'travel-min',
      headline: 'Check the trip-time bounds.',
    })
  }

  if (base.clock.offsets.length === 0) {
    missing.push({
      field: 'clock',
      message: 'At least one clock offset is required.',
      evidenceId: base.clock.id,
      focus: 'clock-offsets',
      headline: 'Set at least one dock clock offset.',
    })
  }

  return missing
}

export function missingFields(s: ViewState): MissingField[] {
  return missingBaseFields(s.base)
}

export function findAt(
  result: FullSolveResult | SolveResult | null,
  k: number,
  offset: number,
): Scenario | undefined {
  if (!result) return undefined
  return result.scenarios.find(
    (scenario, index) => scenario.offset === offset && index % 2 === k,
  )
}

export function currentScenario(
  s: ViewState,
  result: FullSolveResult | null,
): Scenario | undefined {
  return findAt(result, s.k, s.o)
}

export function isFit(scenario: Scenario | undefined): boolean {
  return Boolean(scenario && scenario.violations.length === 0)
}

export function isExcluded(
  s: ViewState,
  q: SolveRequest,
  offset: number,
): boolean {
  return (
    !lim(s).offs.includes(offset) ||
    Boolean(q.calibration && !q.calibration.offsets.includes(offset))
  )
}

export function badLeg(
  scenario: Scenario,
  leg: Scenario['legs'][number],
): string | undefined {
  return scenario.violations.find((violation) =>
    violation.endsWith(`:${leg.departureId}`),
  )
}

export function sameOffsets(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false
  const sortedA = [...a].sort((x, y) => x - y)
  const sortedB = [...b].sort((x, y) => x - y)
  return sortedA.every((value, index) => value === sortedB[index])
}

/* ------------------------------------------------------------------ upload */

export interface UploadedFile {
  key: string
  file: File
  url: string
  role: EvidenceRole
}

export interface AlignedUpload {
  upload: UploadedFile
  entry: ManifestEntry
}

const ROLE_CAPACITY: Record<EvidenceRole, number> = {
  desk: 2,
  dock: 2,
  flashA: 1,
  flashB: 1,
}

const ROLE_IDS: Record<EvidenceRole, readonly string[]> = {
  desk: ['E01', 'E02'],
  dock: ['E03', 'E04'],
  flashA: ['E08'],
  flashB: ['E09'],
}

export function roleCounts(
  uploads: readonly Pick<UploadedFile, 'role'>[],
): Record<EvidenceRole, number> {
  const counts: Record<EvidenceRole, number> = {
    desk: 0,
    dock: 0,
    flashA: 0,
    flashB: 0,
  }
  for (const upload of uploads) counts[upload.role] += 1
  return counts
}

export function suggestRole(
  filename: string,
  uploads: readonly Pick<UploadedFile, 'role'>[],
): EvidenceRole | null {
  const counts = roleCounts(uploads)
  const lower = filename.toLowerCase()
  const available = (role: EvidenceRole) => counts[role] < ROLE_CAPACITY[role]
  if (/flash[_\s-]*a/.test(lower) && available('flashA')) return 'flashA'
  if (/flash[_\s-]*b/.test(lower) && available('flashB')) return 'flashB'
  if (/^(a\d|desk)/.test(lower) && available('desk')) return 'desk'
  if (/^(b\d|dock)/.test(lower) && available('dock')) return 'dock'
  const order: EvidenceRole[] = [
    'desk',
    'desk',
    'dock',
    'dock',
    'flashA',
    'flashB',
  ]
  return order.find(available) ?? null
}

export function assignManifest(
  uploads: readonly UploadedFile[],
): AlignedUpload[] {
  const counters: Record<EvidenceRole, number> = {
    desk: 0,
    dock: 0,
    flashA: 0,
    flashB: 0,
  }
  return uploads.map((upload) => {
    const index = counters[upload.role]
    counters[upload.role] += 1
    const id = ROLE_IDS[upload.role][index] ?? `E${10 + index}`
    return { upload, entry: { id, role: upload.role } }
  })
}

export function validateUploadRoles(
  uploads: readonly Pick<UploadedFile, 'role'>[],
): string | null {
  const counts = roleCounts(uploads)
  if (uploads.length === 0) return 'Choose four stills: two desk and two dock.'
  if (counts.desk !== 2 || counts.dock !== 2) {
    return `Assign exactly two desk stills and two dock stills (currently ${counts.desk} desk, ${counts.dock} dock).`
  }
  if (counts.flashA > 1 || counts.flashB > 1) {
    return 'Use at most one Flash A frame and one Flash B frame.'
  }
  return null
}

export function caseFromExtraction(
  response: {
    observations: {
      id: string
      role: EvidenceRole
      time: string | null
      marking: string | null
      destination: string | null
      needsReview: boolean
    }[]
    witness: Witness | null
    mode: 'live' | 'cached'
  },
  aligned: readonly AlignedUpload[],
  witnessText: string,
): CaseData {
  const images: Record<string, string> = {}
  for (const { upload, entry } of aligned) images[entry.id] = upload.url
  const byId = new Map(response.observations.map((obs) => [obs.id, obs]))

  const departures: Departure[] = aligned
    .filter(({ entry }) => entry.role === 'desk')
    .sort((a, b) => a.entry.id.localeCompare(b.entry.id))
    .map(({ entry }) => {
      const obs = byId.get(entry.id)
      return {
        id: entry.id,
        time: obs?.time ?? '',
        marking: obs?.marking ?? '',
        item: '',
      }
    })

  const arrivals: Arrival[] = aligned
    .filter(({ entry }) => entry.role === 'dock')
    .sort((a, b) => a.entry.id.localeCompare(b.entry.id))
    .map(({ entry }) => {
      const obs = byId.get(entry.id)
      return {
        id: entry.id,
        time: obs?.time ?? '',
        destination: obs?.destination ?? '',
        marking: null,
      }
    })

  const flashA = response.observations.find((obs) => obs.role === 'flashA')
  const flashB = response.observations.find((obs) => obs.role === 'flashB')
  let exact: Calibration = { id: 'E08', offsets: [] }
  if (
    flashA?.time &&
    flashB?.time &&
    goodTime(flashA.time) &&
    goodTime(flashB.time)
  ) {
    const diff = sec(flashB.time) - sec(flashA.time)
    if (diff >= 0) {
      exact = {
        id: 'E08',
        offsets: [diff],
        timeA: flashA.time,
        timeB: flashB.time,
      }
    }
  }

  const witness: Witness | null = response.witness
    ? {
        id: response.witness.id || 'E07',
        text: response.witness.text,
        marking: response.witness.marking ?? null,
        destination: response.witness.destination ?? null,
      }
    : witnessText.trim()
      ? {
          id: 'E07',
          text: witnessText.trim(),
          marking: null,
          destination: null,
        }
      : null

  return {
    key: 'live',
    name: 'Live upload',
    note: '',
    departures,
    arrivals,
    target: {
      destination: arrivals[0]?.destination ?? '',
      requiredItem: '',
    },
    travel: { id: 'E05', min: 4, max: 11 },
    clock: { id: 'E06', offsets: [5, 6, 7] },
    witness,
    blur: { id: 'E08', offsets: [] },
    exact,
    start: 'none',
    images,
    source: 'live',
    extractionMode: response.mode,
  }
}

export function caseManual(
  aligned: readonly AlignedUpload[],
  witnessText: string,
): CaseData {
  const images: Record<string, string> = {}
  for (const { upload, entry } of aligned) images[entry.id] = upload.url
  const departures: Departure[] = aligned
    .filter(({ entry }) => entry.role === 'desk')
    .sort((a, b) => a.entry.id.localeCompare(b.entry.id))
    .map(({ entry }) => ({ id: entry.id, time: '', marking: '', item: '' }))
  const arrivals: Arrival[] = aligned
    .filter(({ entry }) => entry.role === 'dock')
    .sort((a, b) => a.entry.id.localeCompare(b.entry.id))
    .map(({ entry }) => ({
      id: entry.id,
      time: '',
      destination: '',
      marking: null,
    }))
  return {
    key: 'live',
    name: 'Live upload',
    note: '',
    departures,
    arrivals,
    target: { destination: '', requiredItem: '' },
    travel: { id: 'E05', min: 4, max: 11 },
    clock: { id: 'E06', offsets: [5, 6, 7] },
    witness: witnessText.trim()
      ? {
          id: 'E07',
          text: witnessText.trim(),
          marking: null,
          destination: null,
        }
      : null,
    blur: { id: 'E08', offsets: [] },
    exact: { id: 'E08', offsets: [] },
    start: 'none',
    images,
    source: 'live',
    extractionMode: 'manual',
  }
}

export function modeLabel(base: CaseData): string {
  if (base.source === 'sample') return 'Sample data'
  if (base.extractionMode === 'cached') return 'Cached extraction'
  if (base.extractionMode === 'manual') return 'Manual entry'
  return 'Live extraction'
}

export function footerText(base: CaseData): string {
  if (base.key === 'venue1')
    return 'Stills from HackOrbit problem statement 04. Routes are possible reconstructions.'
  if (base.key === 'venue2')
    return 'Venue 2 is synthetic, with sample times and no stills.'
  return 'Uploaded stills. Routes are possible reconstructions.'
}
