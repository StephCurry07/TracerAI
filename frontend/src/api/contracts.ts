/**
 * Wire types for the TracerAI demo.
 *
 * Source of truth: TECHNICAL_ARCHITECTURE.md ("Evidence to request", "Solver
 * contract", "Explain the decision") and the seven files in `/fixtures`.
 * Dev A owns the backend Pydantic models (app/models.py); these types must stay
 * field-for-field identical. A contract change happens in both places at once,
 * with the fixtures.
 */

/** Solver verdicts. INCOMPLETE is a UI state, never returned by the solver. */
export type SolveStatus =
  | 'VERIFIED'
  | 'MISROUTED'
  | 'INCONCLUSIVE'
  | 'INCONSISTENT'

/** What the decision strip renders: the four solver verdicts plus INCOMPLETE. */
export type DisplayStatus = SolveStatus | 'INCOMPLETE'

/** Camera role assigned to an uploaded still. */
export type EvidenceRole = 'desk' | 'dock' | 'flashA' | 'flashB'

/** A case leaving the desk camera. `marking` is what the sticker showed. */
export interface Departure {
  id: string
  /** HH:MM:SS on the desk (reference) clock. */
  time: string
  /** Visible sticker; must be reviewed and confirmed, never invented. */
  marking: string
  /** Inventory key resolved from the sticker. */
  item: string
}

/** A case seen by the loading camera. The marking is always unknown. */
export interface Arrival {
  id: string
  /** HH:MM:SS on the loading (B) clock, recorded, never corrected here. */
  time: string
  destination: string
  /** Plain backs: null is the expected value, not a missing reading. */
  marking: null
}

/** The operational goal: which item must reach which destination. */
export interface Target {
  destination: string
  requiredItem: string
}

/** Inclusive walking-time window in whole seconds. */
export interface Travel {
  id: string
  min: number
  max: number
}

/** Allowed clock offsets. Positive means B runs ahead of A. */
export interface Clock {
  id: string
  offsets: number[]
}

/**
 * Blurred calibration carries only a range. An exact flash also carries both
 * flash times, and its singleton must equal timeB - timeA.
 */
export interface Calibration {
  id: string
  offsets: number[]
  timeA?: string
  timeB?: string
}

/**
 * Testimony is soft evidence: it annotates scenarios and never changes
 * feasibility. Unrecognized references stay null and the text is preserved.
 */
export interface Witness {
  id: string
  text: string
  marking: string | null
  destination: string | null
}

/** Complete reviewed snapshot: the only body accepted by /api/solve. */
export interface SolveRequest {
  departures: Departure[]
  arrivals: Arrival[]
  target: Target
  travel: Travel
  clock: Clock
  calibration: Calibration | null
  witness: Witness | null
}

export interface Leg {
  departureId: string
  arrivalId: string
  /** arrival.time - shared offset - departure.time, in whole seconds. */
  seconds: number
}

export interface Scenario {
  offset: number
  /** Legs in departure-ID order. */
  legs: Leg[]
  /** Empty means feasible. `CALIBRATION` first, then `MIN:E02` / `MAX:E01`. */
  violations: string[]
  /** Annotation only: true/false, or null when absent or unresolved. */
  witnessMatch: boolean | null
}

/** Deterministic solver response. The UI never re-derives the verdict. */
export interface SolveResult {
  status: SolveStatus
  feasibleCount: number
  assignmentCount: number
  /** Sorted unique target items across survivors. */
  possibleItems: string[]
  /** Feasible offsets that individually settle identity. */
  resolvingOffsets: number[]
  /** Every enumerated scenario, feasible and rejected, for inspection. */
  scenarios: Scenario[]
}

/* ------------------------------------------------------------------ extract */

/** One extracted record. Missing values are null; dock markings stay null. */
export interface Observation {
  id: string
  role: EvidenceRole
  /** HH:MM:SS as read from the frame; null when unreadable -> needsReview. */
  time: string | null
  marking: string | null
  destination: string | null
  needsReview: boolean
  /**
   * Why a field is blank: two readers disagreed, or the cross-check could not
   * run. Never a value — the operator still supplies or confirms the field.
   */
  reviewNote?: string | null
}

export type ExtractMode = 'live' | 'cached'

export interface ExtractResponse {
  observations: Observation[]
  witness: Witness | null
  mode: ExtractMode
}

/** Manifest entry sent alongside the multipart files, in upload order. */
export interface ManifestEntry {
  id: string
  role: EvidenceRole
}

/* ------------------------------------------------------------------ explain */

export interface ExplainClaim {
  text: string
  evidenceIds: string[]
}

export type ExplainMode = 'validated' | 'template'

export interface ExplainResponse {
  mode: ExplainMode
  claims: ExplainClaim[]
}

/* ------------------------------------------------------------------- errors */

/** Normalized transport and validation failure for the UI error states. */
export interface ApiErrorShape {
  status: number
  message: string
  /** Field path -> message, from FastAPI's 422 detail array. */
  fieldErrors: Record<string, string>
}
