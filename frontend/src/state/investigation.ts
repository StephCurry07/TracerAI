import { create } from "zustand"

import type { SolveRequest, SolveResult } from "../api/contracts"
import { getFixture, type FixtureName } from "../api/fixtures"
import type { StageId } from "../lib/stages"

export type SourceMode = "sample" | "live"

export interface InvestigationState {
  venue: FixtureName
  sourceMode: SourceMode
  snapshot: SolveRequest
  result: SolveResult
  inspectedOffset: number | null
  selectedScenarioKey: string | null
  activeStage: StageId
  requestRevision: number
  loadSample: (name: FixtureName) => void
  resetVenue: () => void
  inspectOffset: (offset: number | null) => void
  selectScenario: (key: string | null) => void
  setStage: (stage: StageId) => void
}

function fixtureState(name: FixtureName) {
  const pair = getFixture(name)
  return {
    venue: name,
    sourceMode: "sample" as const,
    snapshot: structuredClone(pair.request),
    result: structuredClone(pair.response),
    inspectedOffset: pair.request.clock.offsets[0] ?? null,
    selectedScenarioKey: null,
  }
}

const initial = fixtureState("ambiguous")

export const useInvestigation = create<InvestigationState>((set) => ({
  ...initial,
  activeStage: "overview",
  requestRevision: 0,
  loadSample: (name) =>
    set((state) => ({
      ...fixtureState(name),
      requestRevision: state.requestRevision + 1,
    })),
  resetVenue: () =>
    set((state) => ({
      ...fixtureState(state.venue),
      requestRevision: state.requestRevision + 1,
    })),
  inspectOffset: (offset) => set({ inspectedOffset: offset }),
  selectScenario: (key) => set({ selectedScenarioKey: key }),
  setStage: (stage) => set({ activeStage: stage }),
}))
