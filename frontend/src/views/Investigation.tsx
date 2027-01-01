import { RotateCcw } from "lucide-react"

import { DecisionStrip } from "@/components/DecisionStrip"
import { EvidenceRail } from "@/components/EvidenceRail"
import { ReasonPanel } from "@/components/ReasonPanel"
import { SampleSwitcher } from "@/components/SampleSwitcher"
import { ScenarioTable } from "@/components/ScenarioTable"
import { Timeline } from "@/components/Timeline"
import { WhatIfPanel } from "@/components/WhatIfPanel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useInvestigation } from "@/state/investigation"

export function Investigation() {
  const venue = useInvestigation((state) => state.venue)
  const sourceMode = useInvestigation((state) => state.sourceMode)
  const snapshot = useInvestigation((state) => state.snapshot)
  const result = useInvestigation((state) => state.result)
  const inspectedOffset = useInvestigation((state) => state.inspectedOffset)
  const loadSample = useInvestigation((state) => state.loadSample)
  const resetVenue = useInvestigation((state) => state.resetVenue)
  const inspectOffset = useInvestigation((state) => state.inspectOffset)

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-6 py-3">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="grid size-7 place-items-center rounded-md bg-accent text-xs font-semibold text-white"
            >
              T
            </span>
            <span className="text-sm font-semibold tracking-tight">TracerAI</span>
          </div>
          <SampleSwitcher venue={venue} onSelect={loadSample} />
          <div className="ml-auto flex items-center gap-2">
            <Badge className="border border-line bg-canvas text-muted">Sample replay</Badge>
            <Button variant="outline" size="sm" onClick={resetVenue}>
              <RotateCcw aria-hidden="true" className="size-3.5" />
              Reset
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 px-6 py-4">
        <DecisionStrip snapshot={snapshot} result={result} sourceMode={sourceMode} />
        <div className="grid gap-4 xl:grid-cols-[288px_minmax(0,1fr)_320px]">
          <EvidenceRail snapshot={snapshot} />
          <div className="min-w-0 space-y-4">
            <Timeline snapshot={snapshot} inspectedOffset={inspectedOffset} onInspectOffset={inspectOffset} />
            <ScenarioTable result={result} />
          </div>
          <ReasonPanel snapshot={snapshot} result={result} />
        </div>
        <WhatIfPanel />
        <footer className="pb-2 text-xs text-muted">
          Sample mode uses the seven root fixtures directly. Backend not required; live extraction and solving arrive
          in the next checkpoints.
        </footer>
      </main>
    </div>
  )
}
