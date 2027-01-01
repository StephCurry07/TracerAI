/**
 * The single investigation store (FRONTEND.md §5 `state/investigation.ts`).
 *
 * Invariants kept here:
 *  - `baseline` is the venue's original evidence and is never mutated.
 *  - `reviewed` is the complete snapshot that would be sent to /api/solve.
 *  - every evidence change bumps `revision`; a response from an older revision
 *    is discarded, so a venue switch can never paint stale scenarios.
 *  - sample mode is a labelled replay: it holds Dev A's expected response and
 *    never pretends to be live extraction.
 */
import { create } from 'zustand'
import type {
  Calibration,
  ExplainResponse,
  ExtractResponse,
  SolveRequest,
  SolveResult,
  Travel,
} from '@/api/contracts'
import {
  ApiError,
  explain as explainRequest,
  solve as solveRequest,
} from '@/api/client'
import {
  DEFAULT_FIXTURE_BY_VENUE,
  cloneRequest,
  fixtureById,
  type FixtureId,
  type VenueId,
} from '@/api/fixtures'
import type { LiveSource } from '@/lib/liveDraft'
import { feasibleOffsets, scenarioKey } from '@/lib/scenarios'
import { missingRequired } from '@/lib/validate'

export type SourceMode = 'sample' | 'live'
export type RequestState = 'idle' | 'pending' | 'error'
export type ResultSource = 'sample' | 'live'
export type LiveSheet = 'closed' | 'upload' | 'review'

/** The answer screen is the default; the workbench keeps every detail. */
export type ViewMode = 'answer' | 'workbench'

/**
 * Evidence edits are explicit and reversible. Each one is an assumption the
 * operator can discard; none of them rewrites the recorded observations.
 */
export interface Edits {
  /** Include the calibration record (blurred range or exact flash). */
  calibration: boolean
  /** A calibration preset applied over the base clock, replacing baseline calibration. */
  calibrationOverride: Calibration | null
  /** Include the witness statement (annotation only). */
  witness: boolean
  /** What-if travel bound. Labeled as a simulation, never as evidence. */
  travel: Travel | null
}

const NO_EDITS: Edits = {
  calibration: true,
  calibrationOverride: null,
  witness: true,
  travel: null,
}

/** Abort handles live outside the store: they are not render state. */
let solveController: AbortController | null = null
let explainController: AbortController | null = null

function applyEdits(base: SolveRequest, edits: Edits): SolveRequest {
  const next = cloneRequest(base)
  if (!edits.calibration) {
    next.calibration = null
  } else if (edits.calibrationOverride) {
    next.calibration = { ...edits.calibrationOverride }
  }
  if (!edits.witness) next.witness = null
  if (edits.travel) next.travel = { ...edits.travel }
  return next
}

/** Lowest surviving offset, so the first frame shows a real route. */
function preferredOffset(result: SolveResult, request: SolveRequest): number {
  const offsets = feasibleOffsets(result)
  return offsets[0] ?? request.clock.offsets[0] ?? 0
}

/** First feasible row at an offset becomes the inspected row. */
function rowAt(result: SolveResult, offset: number): string | null {
  const row =
    result.scenarios.find(
      (scenario) =>
        scenario.offset === offset && scenario.violations.length === 0,
    ) ?? result.scenarios.find((scenario) => scenario.offset === offset)
  return row ? scenarioKey(row) : null
}

const INITIAL = fixtureById(DEFAULT_FIXTURE_BY_VENUE.venue1)

interface InvestigationState {
  mode: SourceMode
  venue: VenueId
  sampleId: FixtureId
  baseline: SolveRequest
  reviewed: SolveRequest
  result: SolveResult | null
  resultSource: ResultSource | null
  explanation: ExplainResponse | null
  solveState: RequestState
  explainState: RequestState
  error: string | null
  fieldErrors: Record<string, string>
  revision: number
  inspectedOffset: number
  selectedScenario: string | null
  selectedEvidenceId: string | null
  edits: Edits
  /** Which screen is showing: the one-line answer, or the full workbench. */
  view: ViewMode
  /** Evidence ledger drawer, opened from a citation or the ledger button. */
  evidenceOpen: boolean
  /** Upload / review dialog. */
  liveSheet: LiveSheet
  /** Last extraction response, kept for source-vs-reviewed comparisons. */
  extraction: ExtractResponse | null
  /** Object URLs for uploaded stills, keyed by stable evidence ID. */
  liveSources: Record<string, LiveSource>

  loadSample: (id: FixtureId) => void
  setVenue: (venue: VenueId) => void
  reset: () => void
  inspectOffset: (offset: number) => void
  selectScenario: (key: string | null) => void
  selectEvidence: (id: string | null) => void
  setView: (view: ViewMode) => void
  openEvidence: (id?: string) => void
  closeEvidence: () => void
  openUpload: () => void
  openReview: () => void
  closeLiveSheet: () => void
  commitLiveReview: (
    snapshot: SolveRequest,
    extraction: ExtractResponse | null,
    sources: Record<string, LiveSource>,
  ) => void
  setCalibrationIncluded: (included: boolean) => void
  applyCalibration: (calibration: Calibration) => void
  setWitnessIncluded: (included: boolean) => void
  setTravelSimulation: (travel: Travel | null) => void
  discardSimulation: () => void
  solveNow: () => Promise<void>
  requestExplanation: () => Promise<void>
}

export const useInvestigation = create<InvestigationState>()((set, get) => {
  /**
   * Apply an evidence edit, then recompute from the *original* baseline.
   * Sample mode cannot solve (no backend), so it stays a labelled replay and
   * the controls say why instead of inventing a verdict.
   */
  const commit = (edits: Edits) => {
    solveController?.abort()
    explainController?.abort()
    const { baseline, mode, revision, result } = get()
    set({
      edits,
      reviewed: applyEdits(baseline, edits),
      revision: revision + 1,
      result: mode === 'live' ? null : result,
      resultSource: mode === 'live' ? null : get().resultSource,
      explanation: null,
      explainState: 'idle',
      error: null,
      fieldErrors: {},
      selectedScenario: null,
    })
    if (mode === 'live') void get().solveNow()
  }

  const initialOffset = preferredOffset(INITIAL.response, INITIAL.request)

  return {
    mode: 'sample',
    venue: INITIAL.venue,
    sampleId: INITIAL.id,
    baseline: cloneRequest(INITIAL.request),
    reviewed: cloneRequest(INITIAL.request),
    result: INITIAL.response,
    resultSource: 'sample',
    explanation: null,
    solveState: 'idle',
    explainState: 'idle',
    error: null,
    fieldErrors: {},
    revision: 1,
    inspectedOffset: initialOffset,
    selectedScenario: rowAt(INITIAL.response, initialOffset),
    selectedEvidenceId: null,
    edits: NO_EDITS,
    view: 'answer',
    evidenceOpen: false,
    liveSheet: 'closed',
    extraction: null,
    liveSources: {},

    loadSample: (id) => {
      solveController?.abort()
      explainController?.abort()
      const fixture = fixtureById(id)
      const baseline = cloneRequest(fixture.request)
      const offset = preferredOffset(fixture.response, baseline)
      set((state) => ({
        mode: 'sample',
        venue: fixture.venue,
        sampleId: id,
        baseline,
        reviewed: cloneRequest(baseline),
        result: fixture.response,
        resultSource: 'sample',
        explanation: null,
        solveState: 'idle',
        explainState: 'idle',
        error: null,
        fieldErrors: {},
        revision: state.revision + 1,
        inspectedOffset: offset,
        selectedScenario: rowAt(fixture.response, offset),
        selectedEvidenceId: null,
        evidenceOpen: false,
        liveSheet: 'closed',
        extraction: null,
        liveSources: {},
        edits: NO_EDITS,
      }))
    },

    setVenue: (venue) => {
      get().loadSample(DEFAULT_FIXTURE_BY_VENUE[venue])
    },

    reset: () => {
      const { mode, venue } = get()
      if (mode === 'sample') {
        get().loadSample(DEFAULT_FIXTURE_BY_VENUE[venue])
        return
      }
      solveController?.abort()
      explainController?.abort()
      const baseline = get().baseline
      set((state) => ({
        reviewed: cloneRequest(baseline),
        result: null,
        resultSource: null,
        explanation: null,
        explainState: 'idle',
        error: null,
        fieldErrors: {},
        revision: state.revision + 1,
        inspectedOffset: baseline.clock.offsets[0] ?? 0,
        edits: NO_EDITS,
        selectedScenario: null,
        selectedEvidenceId: null,
        evidenceOpen: false,
        liveSheet: 'closed',
      }))
      void get().solveNow()
    },

    inspectOffset: (offset) => {
      const { result } = get()
      set({
        inspectedOffset: offset,
        selectedScenario: result ? rowAt(result, offset) : null,
      })
    },

    selectScenario: (key) => set({ selectedScenario: key }),

    selectEvidence: (id) => set({ selectedEvidenceId: id }),

    setView: (view) => set({ view }),

    openEvidence: (id) =>
      set((state) => ({
        evidenceOpen: true,
        selectedEvidenceId: id ?? state.selectedEvidenceId,
      })),

    closeEvidence: () => set({ evidenceOpen: false }),

    openUpload: () => set({ liveSheet: 'upload' }),

    openReview: () => set({ liveSheet: 'review' }),

    closeLiveSheet: () => set({ liveSheet: 'closed' }),

    commitLiveReview: (snapshot, extraction, sources) => {
      solveController?.abort()
      explainController?.abort()
      const baseline = cloneRequest(snapshot)
      set((state) => ({
        mode: 'live',
        baseline,
        reviewed: cloneRequest(baseline),
        result: null,
        resultSource: null,
        explanation: null,
        solveState: 'idle',
        explainState: 'idle',
        error: null,
        fieldErrors: {},
        revision: state.revision + 1,
        inspectedOffset: baseline.clock.offsets[0] ?? 0,
        selectedScenario: null,
        selectedEvidenceId: null,
        evidenceOpen: false,
        liveSheet: 'closed',
        extraction,
        liveSources: sources,
        edits: NO_EDITS,
      }))
      void get().solveNow()
    },

    setCalibrationIncluded: (included) =>
      commit({
        ...get().edits,
        calibration: included,
        calibrationOverride: null,
      }),

    applyCalibration: (calibration) =>
      commit({
        ...get().edits,
        calibration: true,
        calibrationOverride: calibration,
      }),

    setWitnessIncluded: (included) =>
      commit({ ...get().edits, witness: included }),

    setTravelSimulation: (travel) => commit({ ...get().edits, travel }),

    discardSimulation: () => commit({ ...get().edits, travel: null }),

    solveNow: async () => {
      const request = get().reviewed
      if (missingRequired(request).length > 0) {
        // INCOMPLETE: withhold advice, keep the reviewed evidence on screen.
        set({ solveState: 'idle', result: null, explanation: null })
        return
      }
      solveController?.abort()
      const controller = new AbortController()
      solveController = controller
      const revision = get().revision
      set({ solveState: 'pending', error: null, fieldErrors: {} })
      try {
        const result = await solveRequest(request, controller.signal)
        if (get().revision !== revision) return // stale response, dropped
        const offset = preferredOffset(result, request)
        set({
          result,
          resultSource: 'live',
          solveState: 'idle',
          explanation: null,
          explainState: 'idle',
          inspectedOffset: offset,
          selectedScenario: rowAt(result, offset),
        })
        void get().requestExplanation()
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (get().revision !== revision) return
        set({
          solveState: 'error',
          result: null,
          explanation: null,
          error: error instanceof Error ? error.message : 'Solve failed',
          fieldErrors: error instanceof ApiError ? error.fieldErrors : {},
        })
      }
    },

    requestExplanation: async () => {
      const { reviewed, mode, result } = get()
      if (mode !== 'live' || !result) return
      explainController?.abort()
      const controller = new AbortController()
      explainController = controller
      const revision = get().revision
      set({ explainState: 'pending' })
      try {
        const explanation = await explainRequest(reviewed, controller.signal)
        if (get().revision !== revision) return
        set({ explanation, explainState: 'idle' })
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (get().revision !== revision) return
        // A template keeps the screen complete when the explain route is down.
        set({ explanation: null, explainState: 'error' })
      }
    },
  }
})
