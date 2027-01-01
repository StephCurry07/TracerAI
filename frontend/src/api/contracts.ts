export type ObservationRole = "desk" | "dock" | "flashA" | "flashB"

export type Status =
  | "INCOMPLETE"
  | "INCONCLUSIVE"
  | "VERIFIED"
  | "MISROUTED"
  | "INCONSISTENT"

export type ExtractionMode = "live" | "cached"

export type ExplanationMode = "validated" | "template"

export interface Departure {
  id: string
  time: string
  marking: string
  item: string
}

export interface Arrival {
  id: string
  time: string
  destination: string
  marking: null
}

export interface Target {
  destination: string
  requiredItem: string
}

export interface Travel {
  id: string
  min: number
  max: number
}

export interface Clock {
  id: string
  offsets: number[]
}

export interface Calibration {
  id: string
  offsets: number[]
  timeA?: string
  timeB?: string
}

export interface Witness {
  id: string
  text: string
  marking: string | null
  destination: string | null
}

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
  seconds: number
}

export interface Scenario {
  offset: number
  legs: Leg[]
  violations: string[]
  witnessMatch: boolean | null
}

export interface SolveResult {
  status: Status
  feasibleCount: number
  assignmentCount: number
  possibleItems: string[]
  resolvingOffsets: number[]
  scenarios: Scenario[]
}

export interface FixturePair {
  request: SolveRequest
  response: SolveResult
}

export interface Observation {
  id: string
  role: ObservationRole
  time: string | null
  marking: string | null
  destination: string | null
  needsReview: boolean
}

export interface WitnessExtraction {
  id: string
  text: string
  marking: string | null
  destination: string | null
}

export interface ExtractionResponse {
  observations: Observation[]
  witness: WitnessExtraction | null
  mode: ExtractionMode
}

export interface Claim {
  text: string
  evidenceIds: string[]
}

export interface ExplanationResponse {
  mode: ExplanationMode
  claims: Claim[]
}

export interface ManifestEntry {
  id: string
  role: ObservationRole
}
