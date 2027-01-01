import { CircleCheck, CircleHelp, CircleX, FileQuestion, TriangleAlert } from "lucide-react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { Badge } from "@/components/ui/badge"
import { STATUS_META, decisionCopy, formatOffsets, type Tone } from "@/lib/decision"
import { cn } from "@/lib/utils"

const ICONS = {
  INCOMPLETE: FileQuestion,
  INCONCLUSIVE: CircleHelp,
  VERIFIED: CircleCheck,
  MISROUTED: CircleX,
  INCONSISTENT: TriangleAlert,
} as const

const TONE_BADGE: Record<Tone, string> = {
  muted: "border-line bg-white/5 text-muted",
  uncertain: "border-uncertain/40 bg-uncertain/10 text-uncertain",
  verified: "border-verified/40 bg-verified/10 text-verified",
  rejected: "border-rejected/40 bg-rejected/10 text-rejected",
  conflict: "border-conflict/40 bg-conflict/10 text-conflict",
}

interface DecisionStripProps {
  snapshot: SolveRequest
  result: SolveResult
  sourceMode: "sample" | "live"
}

export function DecisionStrip({ snapshot, result, sourceMode }: DecisionStripProps) {
  const meta = STATUS_META[result.status]
  const Icon = ICONS[result.status]
  const copy = decisionCopy(snapshot, result)
  const metrics = [
    { label: "Destination", value: snapshot.target.destination },
    { label: "Required item", value: snapshot.target.requiredItem },
    { label: "Feasible scenarios", value: String(result.feasibleCount) },
    { label: "Assignments", value: String(result.assignmentCount) },
    {
      label: "Possible items",
      value: result.possibleItems.length ? result.possibleItems.join(", ") : "None",
    },
    { label: "Resolving offsets", value: formatOffsets(result.resolvingOffsets) },
  ]

  return (
    <section aria-label="Decision" className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={cn("border", TONE_BADGE[meta.tone])}>
              <Icon aria-hidden="true" className="size-3.5" />
              {meta.label}
            </Badge>
            <span className="text-xs text-muted">
              {sourceMode === "sample" ? "Sample replay · fixture pair" : "Live solve"}
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{copy.headline}</h1>
          <p className="text-sm text-muted">
            {copy.action} <span className="text-muted">Next: {meta.secondaryAction}.</span>
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3 xl:grid-cols-2">
          {metrics.map((metric) => (
            <div key={metric.label} className="min-w-0">
              <dt className="text-xs text-muted">{metric.label}</dt>
              <dd className="truncate font-medium text-ink tabular-nums">{metric.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
