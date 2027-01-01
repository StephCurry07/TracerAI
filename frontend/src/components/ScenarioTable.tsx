import { motion, useReducedMotion } from "motion/react"
import { Check, CircleCheck, CircleX } from "lucide-react"

import type { Scenario, SolveResult } from "@/api/contracts"
import { EASE_OUT } from "@/lib/motion"
import { cn } from "@/lib/utils"

interface ScenarioTableProps {
  result: SolveResult
}

function decodeViolation(violation: string): string {
  if (violation === "CALIBRATION") return "Clock excluded"
  const [kind, departureId] = violation.split(":")
  if (kind === "MIN") return `Min · ${departureId}`
  if (kind === "MAX") return `Max · ${departureId}`
  return violation
}

export function ScenarioTable({ result }: ScenarioTableProps) {
  const reduceMotion = useReducedMotion()

  return (
    <section className="panel-card overflow-hidden" aria-label="Candidate scenarios">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5">
        <div>
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-slate-900">
            Candidate scenarios
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {result.feasibleCount} feasible of {result.scenarios.length} timing scenarios · read from the sample response
          </p>
        </div>
        <div className="flex items-center gap-3.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Feasible
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-rose-500" />
            Rejected
          </span>
        </div>
      </div>

      <div className="overflow-x-auto px-2 pb-3">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
              <th className="px-3 py-2 font-bold">Offset</th>
              <th className="px-3 py-2 font-bold">Assignment</th>
              <th className="px-3 py-2 font-bold">Result</th>
              <th className="px-3 py-2 font-bold">Witness</th>
            </tr>
          </thead>
          <tbody>
            {result.scenarios.map((scenario, index) => (
              <ScenarioRow
                key={`${scenario.offset}-${index}`}
                scenario={scenario}
                index={index}
                reduceMotion={reduceMotion}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function ScenarioRow({
  scenario,
  index,
  reduceMotion,
}: {
  scenario: Scenario
  index: number
  reduceMotion: boolean | null
}) {
  const rejected = scenario.violations.length > 0

  return (
    <motion.tr
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.25, delay: reduceMotion ? 0 : 0.04 * index, ease: EASE_OUT }}
      className={cn(
        "border-t border-slate-900/[0.05] transition-colors hover:bg-slate-900/[0.025]",
        rejected && "bg-rose-50/40",
      )}
    >
      <td className="px-3 py-2.5 align-middle">
        <span className="inline-flex rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-medium text-slate-700 tabular-nums">
          +{scenario.offset} s
        </span>
      </td>
      <td className="px-3 py-2.5 align-middle">
        <div className="flex flex-wrap items-center gap-1.5">
          {scenario.legs.map((leg) => (
            <span
              key={leg.departureId}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] tabular-nums",
                rejected
                  ? "border-slate-200/60 bg-slate-50/70 text-slate-400"
                  : "border-slate-200/90 bg-white text-slate-600 shadow-sm shadow-slate-900/5",
              )}
            >
              {leg.departureId}
              <span className="text-slate-300">→</span>
              {leg.arrivalId}
              <span className={cn("ml-0.5 font-semibold", rejected ? "text-slate-400" : "text-slate-900")}>
                {leg.seconds} s
              </span>
            </span>
          ))}
        </div>
      </td>
      <td className="px-3 py-2.5 align-middle">
        {rejected ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
              <CircleX aria-hidden="true" className="size-3.5" />
              Rejected
            </span>
            {scenario.violations.map((violation) => (
              <span
                key={violation}
                className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-rose-600"
              >
                {decodeViolation(violation)}
              </span>
            ))}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
            <CircleCheck aria-hidden="true" className="size-3.5" />
            Feasible
          </span>
        )}
      </td>
      <td className="px-3 py-2.5 align-middle text-xs">
        {scenario.witnessMatch === true ? (
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
            <Check aria-hidden="true" className="size-3.5" />
            Match
          </span>
        ) : scenario.witnessMatch === false ? (
          <span className="text-slate-400">No match</span>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
    </motion.tr>
  )
}
