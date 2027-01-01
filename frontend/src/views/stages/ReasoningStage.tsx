import { motion, useReducedMotion, type MotionProps } from "motion/react"
import { Clock, MessageSquareQuote, ShieldCheck, Sparkles, Target } from "lucide-react"
import type { ReactNode } from "react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { StageHeader } from "@/components/StageHeader"
import { formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"

interface ReasoningStageProps {
  snapshot: SolveRequest
  result: SolveResult
}

function Panel({
  icon,
  iconClass,
  title,
  meta,
  children,
  motionProps,
}: {
  icon: ReactNode
  iconClass: string
  title: string
  meta?: string
  children: ReactNode
  motionProps: MotionProps
}) {
  return (
    <motion.section {...motionProps} className="panel-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`grid size-8 place-items-center rounded-xl border bg-gradient-to-br shadow-sm ${iconClass}`}>
            {icon}
          </span>
          <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{title}</h2>
        </div>
        {meta ? <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">{meta}</span> : null}
      </div>
      <div className="mt-4">{children}</div>
    </motion.section>
  )
}

export function ReasoningStage({ snapshot, result }: ReasoningStageProps) {
  const reduceMotion = useReducedMotion()
  const destination = snapshot.target.destination
  const calibration = snapshot.calibration
  const settles = result.resolvingOffsets.length > 0
  const calibrationLabel = calibration
    ? calibration.timeA && calibration.timeB
      ? `Exact flash · +${calibration.offsets.join(", +")} s`
      : `Blurred · +${calibration.offsets.join(", +")} s`
    : "None"

  const panelMotion = (index: number) => ({
    initial: reduceMotion ? false : { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.05 * index, ease: EASE_OUT },
  })

  const constraints = [
    { label: "Target", value: `${destination} van` },
    { label: "Required item", value: snapshot.target.requiredItem },
    { label: "Clock offsets", value: formatOffsets(snapshot.clock.offsets), mono: true },
    { label: "Travel window", value: `${snapshot.travel.min}–${snapshot.travel.max} s`, mono: true },
    { label: "Calibration", value: calibrationLabel, mono: true },
    { label: "Witness", value: snapshot.witness ? `${snapshot.witness.id} attached` : "None" },
  ]

  return (
    <div className="space-y-6">
      <StageHeader
        step="05"
        eyebrow="Reasoning"
        title="Why the evidence points here"
        description="Resolving offsets, the next observation and the constraints behind the verdict — all derived from the solver result."
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel
            icon={<Target aria-hidden="true" className="size-4" />}
            iconClass="border-indigo-100 from-indigo-50 to-violet-50 text-indigo-600"
            title="Resolving offsets"
            meta="Settle identity"
            motionProps={panelMotion(0)}
          >
            <div className="flex flex-wrap gap-2">
              {settles ? (
                result.resolvingOffsets.map((offset) => (
                  <span
                    key={offset}
                    className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-violet-50 px-3.5 py-2 font-mono text-base font-semibold text-indigo-700 shadow-sm shadow-indigo-500/10 tabular-nums"
                  >
                    +{offset} s
                  </span>
                ))
              ) : (
                <span className="text-sm text-slate-400">None</span>
              )}
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {settles
                ? `At these offsets every surviving assignment agrees on the ${destination} load. The precise travel times may still be unknown.`
                : `No single feasible offset makes every surviving assignment agree on the ${destination} load. Direct identity evidence is needed.`}
            </p>
          </Panel>

          <Panel
            icon={<Sparkles aria-hidden="true" className="size-4" />}
            iconClass="border-amber-100 from-amber-50 to-orange-50 text-amber-600"
            title="Next observation"
            meta="CP2 template"
            motionProps={panelMotion(1)}
          >
            <p className="text-sm leading-relaxed text-slate-600">
              {settles
                ? `Check whether the loading clock is at least ${Math.min(...result.resolvingOffsets)} s ahead. Grounded next-observation questions and templates arrive in CP2.`
                : `Seek a clear view of a loaded case marking. Grounded next-observation questions and templates arrive in CP2.`}
            </p>
            <span className="mt-4 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
              Template scaffold
            </span>
          </Panel>

          <Panel
            icon={<ShieldCheck aria-hidden="true" className="size-4" />}
            iconClass="border-emerald-100 from-emerald-50 to-teal-50 text-emerald-600"
            title="Grounded explanation"
            meta="CP2"
            motionProps={panelMotion(2)}
          >
            <p className="text-sm leading-relaxed text-slate-600">
              The model will only select and order supported claims. A validator checks evidence IDs, numbers and
              agreement with the verdict; unsupported claims fall back to a complete deterministic template.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px] font-semibold text-slate-500">
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-sm">1 · Claim catalog</span>
              <span className="text-slate-300">→</span>
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-sm">2 · Validator</span>
              <span className="text-slate-300">→</span>
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-sm">
                3 · Template fallback
              </span>
            </div>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel
            icon={<Clock aria-hidden="true" className="size-4" />}
            iconClass="border-sky-100 from-sky-50 to-cyan-50 text-sky-600"
            title="Constraints"
            motionProps={panelMotion(1)}
          >
            <dl className="divide-y divide-slate-900/[0.06] text-xs">
              {constraints.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <dt className="text-slate-500">{row.label}</dt>
                  <dd className={`text-right font-medium text-slate-900 ${row.mono ? "font-mono tabular-nums" : ""}`}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>

          <Panel
            icon={<MessageSquareQuote aria-hidden="true" className="size-4" />}
            iconClass="border-amber-100 from-amber-50 to-orange-50 text-amber-600"
            title="Witness annotation"
            meta={snapshot.witness ? "Soft evidence" : undefined}
            motionProps={panelMotion(2)}
          >
            {snapshot.witness ? (
              <div className="space-y-3">
                <blockquote className="rounded-r-xl border-l-2 border-amber-400/80 bg-amber-50/50 px-4 py-3 text-sm leading-relaxed text-slate-800">
                  “{snapshot.witness.text}”
                </blockquote>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Compatibility annotation only — witness evidence never changes feasibility.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No witness statement in this snapshot.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
