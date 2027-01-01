import { motion, useReducedMotion } from "motion/react"
import { Route } from "lucide-react"

import type { Leg, SolveRequest, SolveResult } from "@/api/contracts"
import { EASE_OUT } from "@/lib/motion"
import { cn } from "@/lib/utils"

interface AssignmentCardsProps {
  snapshot: SolveRequest
  result: SolveResult
  inspectedOffset: number | null
}

interface AssignmentGroup {
  key: string
  pairs: { departureId: string; arrivalId: string }[]
  offsets: number[]
  inspectedLegs: Leg[] | null
}

export function AssignmentCards({ snapshot, result, inspectedOffset }: AssignmentCardsProps) {
  const reduceMotion = useReducedMotion()
  const activeOffset = inspectedOffset ?? snapshot.clock.offsets[0] ?? 0
  const departureById = new Map(snapshot.departures.map((departure) => [departure.id, departure]))
  const arrivalById = new Map(snapshot.arrivals.map((arrival) => [arrival.id, arrival]))

  const groups = new Map<string, AssignmentGroup>()
  for (const scenario of result.scenarios) {
    if (scenario.violations.length > 0) continue
    const pairs = [...scenario.legs]
      .sort((a, b) => a.departureId.localeCompare(b.departureId))
      .map((leg) => ({ departureId: leg.departureId, arrivalId: leg.arrivalId }))
    const key = pairs.map((pair) => `${pair.departureId}→${pair.arrivalId}`).join("|")
    const existing = groups.get(key) ?? { key, pairs, offsets: [], inspectedLegs: null }
    if (!existing.offsets.includes(scenario.offset)) {
      existing.offsets.push(scenario.offset)
    }
    if (scenario.offset === activeOffset) {
      existing.inspectedLegs = scenario.legs
    }
    groups.set(key, existing)
  }
  const assignments = [...groups.values()].sort((a, b) => a.key.localeCompare(b.key))
  const rejectedCount = result.scenarios.length - result.feasibleCount

  return (
    <section aria-label="Feasible assignments" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div>
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-slate-900">
            Feasible assignments
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Distinct delivery mappings across all surviving scenarios · {rejectedCount} rejected rows stay inspectable in
            Scenarios
          </p>
        </div>
      </div>

      {assignments.length === 0 ? (
        <div className="panel-card flex items-center gap-3 p-5 text-sm text-slate-500">
          <Route aria-hidden="true" className="size-4 text-slate-400" />
          No feasible assignment in this snapshot.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {assignments.map((assignment, index) => {
            const feasibleHere = assignment.offsets.includes(activeOffset)
            return (
              <motion.article
                key={assignment.key}
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.3, delay: reduceMotion ? 0 : 0.05 * index, ease: EASE_OUT }}
                className="panel-card p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm">
                      <Route aria-hidden="true" className="size-4" />
                    </span>
                    <h3 className="font-display text-[14px] font-semibold tracking-[-0.01em] text-slate-900">
                      Assignment {String.fromCharCode(65 + index)}
                    </h3>
                  </div>
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em]",
                      feasibleHere
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-50 text-slate-500",
                    )}
                  >
                    {feasibleHere ? `Feasible at +${activeOffset} s` : `Rejected at +${activeOffset} s`}
                  </span>
                </div>

                <div className="mt-4 divide-y divide-slate-900/[0.06]">
                  {assignment.pairs.map((pair) => {
                    const departure = departureById.get(pair.departureId)
                    const arrival = arrivalById.get(pair.arrivalId)
                    const leg = assignment.inspectedLegs?.find((item) => item.departureId === pair.departureId)
                    return (
                      <div key={pair.departureId} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2 text-xs">
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
                            {pair.departureId}
                          </span>
                          <span className="font-semibold text-slate-900">{departure?.item ?? "—"}</span>
                          <span className="text-slate-300">→</span>
                          <span className="rounded-md border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-600">
                            {pair.arrivalId}
                          </span>
                          <span className="font-semibold text-slate-900">{arrival?.destination ?? "—"} van</span>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 font-mono text-xs font-semibold tabular-nums",
                            leg ? "text-slate-900" : "text-slate-400",
                          )}
                        >
                          {leg ? `${leg.seconds} s` : "—"}
                        </span>
                      </div>
                    )
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Offsets</span>
                  {[...assignment.offsets]
                    .sort((a, b) => a - b)
                    .map((offset) => (
                      <span
                        key={offset}
                        className={cn(
                          "rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums",
                          offset === activeOffset
                            ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                            : "border-slate-200 bg-slate-50 text-slate-500",
                        )}
                      >
                        +{offset} s
                      </span>
                    ))}
                </div>
              </motion.article>
            )
          })}
        </div>
      )}
    </section>
  )
}
