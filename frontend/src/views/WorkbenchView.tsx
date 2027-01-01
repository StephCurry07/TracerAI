import { AssignmentCards } from '@/components/AssignmentCards'
import { DecisionStrip } from '@/components/DecisionStrip'
import { EvidenceRail } from '@/components/EvidenceRail'
import { ReasonPanel } from '@/components/ReasonPanel'
import { ScenarioTable } from '@/components/ScenarioTable'
import { Timeline } from '@/components/Timeline'
import { WhatIfPanel } from '@/components/WhatIfPanel'

/** Everything at once: the view for reading rejected rows and citations. */
export function WorkbenchView() {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-6 py-3"
    >
      <DecisionStrip />

      <div className="grid gap-3 xl:grid-cols-[288px_minmax(0,1fr)_320px]">
        <div className="min-h-0 xl:max-h-[36rem]">
          <EvidenceRail />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <Timeline />
          <AssignmentCards />
        </div>
        <div className="min-h-0 xl:max-h-[36rem]">
          <ReasonPanel />
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ScenarioTable />
        <WhatIfPanel />
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 pb-4 text-[10px] text-muted">
        <span>
          Advisory only · TracerAI never contacts a driver. Every decision is
          reproducible from the visible evidence.
        </span>
        <span>
          Contract: TECHNICAL_ARCHITECTURE.md · fixtures replayed read-only
        </span>
      </footer>
    </main>
  )
}
