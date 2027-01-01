import type { SolveRequest, SolveResult } from "@/api/contracts"
import { AssignmentCards } from "@/components/AssignmentCards"
import { StageHeader } from "@/components/StageHeader"
import { Timeline } from "@/components/Timeline"

interface TimelineStageProps {
  snapshot: SolveRequest
  result: SolveResult
  inspectedOffset: number | null
  onInspectOffset: (offset: number) => void
}

export function TimelineStage({ snapshot, result, inspectedOffset, onInspectOffset }: TimelineStageProps) {
  return (
    <div className="space-y-6">
      <StageHeader
        step="03"
        eyebrow="Timeline"
        title="Possible reconstructions"
        description="Dock times are corrected by the inspected offset. Inspecting is a preview only — the global verdict stays tied to the full reviewed snapshot."
      />

      <Timeline
        snapshot={snapshot}
        result={result}
        inspectedOffset={inspectedOffset}
        onInspectOffset={onInspectOffset}
      />

      <AssignmentCards snapshot={snapshot} result={result} inspectedOffset={inspectedOffset} />

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" />
          Feasible route
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 border-t-2 border-dashed border-rose-500" />
          Rejected route
        </span>
        <span>Observed markers are camera events · route paths are possible reconstructions, not footage.</span>
      </div>
    </div>
  )
}
