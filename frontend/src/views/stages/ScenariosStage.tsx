import type { SolveRequest, SolveResult } from "@/api/contracts"
import { ScenarioTable } from "@/components/ScenarioTable"
import { StageHeader } from "@/components/StageHeader"
import { cn } from "@/lib/utils"

interface ScenariosStageProps {
  snapshot: SolveRequest
  result: SolveResult
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: string
}) {
  return (
    <div className="min-w-0">
      <div className={cn("font-display text-[1.7rem] font-semibold leading-none tracking-[-0.04em] tabular-nums", tone ?? "text-slate-900")}>
        {value}
      </div>
      <div className="mt-2 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">{label}</div>
    </div>
  )
}

export function ScenariosStage({ snapshot, result }: ScenariosStageProps) {
  const rejectedCount = result.scenarios.length - result.feasibleCount
  const possibleItems = result.possibleItems.length ? result.possibleItems.join(" · ") : "None"

  return (
    <div className="space-y-6">
      <StageHeader
        step="04"
        eyebrow="Scenarios"
        title="Every candidate route, kept on the table"
        description={`Feasible scenarios survive all timing and calibration bounds. Rejected rows stay visible with the exact constraint they violate against the ${snapshot.target.destination} target.`}
      />

      <section aria-label="Scenario summary" className="panel-card flex flex-wrap items-center gap-x-10 gap-y-5 px-6 py-5">
        <Stat label="Feasible scenarios" value={String(result.feasibleCount)} tone="text-emerald-600" />
        <div className="hidden h-10 w-px bg-slate-200/80 sm:block" />
        <Stat label="Rejected scenarios" value={String(rejectedCount)} tone="text-rose-600" />
        <div className="hidden h-10 w-px bg-slate-200/80 sm:block" />
        <Stat label="Assignments" value={String(result.assignmentCount)} />
        <div className="hidden h-10 w-px bg-slate-200/80 sm:block" />
        <Stat label="Possible items" value={possibleItems} />
      </section>

      <ScenarioTable result={result} />
    </div>
  )
}
