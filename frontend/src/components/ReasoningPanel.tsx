import { motion, useReducedMotion } from "motion/react"
import { Sparkles, Target } from "lucide-react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"

interface ReasoningPanelProps {
  snapshot: SolveRequest
  result: SolveResult
}

export function ReasoningPanel({ snapshot, result }: ReasoningPanelProps) {
  const reduceMotion = useReducedMotion()
  const destination = snapshot.target.destination
  const calibration = snapshot.calibration
  const settles = result.resolvingOffsets.length > 0
  const calibrationLabel = calibration
    ? calibration.timeA && calibration.timeB
      ? `Exact flash · +${calibration.offsets.join(", +")} s`
      : `Blurred · +${calibration.offsets.join(", +")} s`
    : "None"

  const constraints = [
    { label: "Target", value: `${destination} van` },
    { label: "Required item", value: snapshot.target.requiredItem },
    { label: "Clock offsets", value: formatOffsets(snapshot.clock.offsets), mono: true },
    { label: "Travel window", value: `${snapshot.travel.min}–${snapshot.travel.max} s`, mono: true },
    { label: "Calibration", value: calibrationLabel, mono: true },
  ]

  const nextObservationText = settles
    ? `Check whether the loading clock is at least ${Math.min(...result.resolvingOffsets)} s ahead. Grounded explanation templates arrive in CP2.`
    : `Seek a clear view of a loaded case marking. Grounded explanation templates arrive in CP2.`

  return (
    <motion.aside
      id="reasoning"
      aria-label="Reasoning"
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.16, ease: EASE_OUT }}
      className="scroll-mt-24 space-y-4"
    >
      <section className="panel-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm">
              <Target aria-hidden="true" className="size-4" />
            </span>
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">Reasoning</h2>
          </div>
          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Solve summary</span>
        </div>

        <div className="mt-4">
          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Resolving offsets</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {settles ? (
              result.resolvingOffsets.map((offset) => (
                <span
                  key={offset}
                  className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-violet-50 px-3 py-1.5 font-mono text-sm font-semibold text-indigo-700 shadow-sm shadow-indigo-500/10 tabular-nums"
                >
                  +{offset} s
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">None</span>
            )}
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
            {settles
              ? `At these offsets every surviving assignment agrees on the ${destination} load.`
              : `No single feasible offset makes every surviving assignment agree on the ${destination} load.`}
          </p>
        </div>

        <div className="mt-4 border-t border-slate-900/[0.06] pt-4">
          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Constraints</p>
          <dl className="mt-2 divide-y divide-slate-900/[0.05] text-xs">
            {constraints.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <dt className="text-slate-500">{row.label}</dt>
                <dd className={`text-right font-medium text-slate-900 ${row.mono ? "font-mono tabular-nums" : ""}`}>
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-5 text-white shadow-[0_28px_70px_-36px_rgba(79,70,229,0.65)]">
        <div className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 -left-10 size-36 rounded-full bg-sky-400/25 blur-2xl" />
        <div className="relative">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-white/85">
            <Sparkles aria-hidden="true" className="size-3" />
            Next observation
          </div>
          <h3 className="mt-3 font-display text-[15px] font-semibold leading-snug tracking-[-0.01em]">
            What would settle the {destination} load?
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-white/80">{nextObservationText}</p>
        </div>
      </section>
    </motion.aside>
  )
}
