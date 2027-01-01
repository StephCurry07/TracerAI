import { motion, useReducedMotion, type Variants } from "motion/react"
import { Clock, Sparkles, Target } from "lucide-react"
import type { ReactNode } from "react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"
import { cn } from "@/lib/utils"

interface ReasonPanelProps {
  snapshot: SolveRequest
  result: SolveResult
}

function Panel({
  icon,
  iconClass,
  title,
  children,
  variants,
}: {
  icon: ReactNode
  iconClass: string
  title: string
  children: ReactNode
  variants: Variants
}) {
  return (
    <motion.div variants={variants} className="panel-card p-4">
      <div className="flex items-center gap-2.5">
        <span className={cn("grid size-8 place-items-center rounded-xl border bg-gradient-to-br shadow-sm", iconClass)}>
          {icon}
        </span>
        <h3 className="font-display text-[13px] font-semibold tracking-[-0.01em] text-slate-900">{title}</h3>
      </div>
      <div className="mt-3.5">{children}</div>
    </motion.div>
  )
}

export function ReasonPanel({ snapshot, result }: ReasonPanelProps) {
  const reduceMotion = useReducedMotion()
  const calibration = snapshot.calibration
  const calibrationLabel = calibration
    ? calibration.timeA && calibration.timeB
      ? `Exact flash · +${calibration.offsets.join(", +")} s`
      : `Blurred · +${calibration.offsets.join(", +")} s`
    : "None"
  const settles = result.resolvingOffsets.length > 0

  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduceMotion ? 0 : 0.06, delayChildren: 0.18 } },
  }
  const item: Variants = {
    hidden: reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT } },
  }

  return (
    <motion.aside variants={container} initial="hidden" animate="show" aria-label="Reasoning" className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500/80">Reasoning</h2>
        <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Solve summary</span>
      </div>

      <Panel
        icon={<Target aria-hidden="true" className="size-4" />}
        iconClass="border-indigo-100 from-indigo-50 to-violet-50 text-indigo-600"
        title="Resolving offsets"
        variants={item}
      >
        <div className="flex flex-wrap gap-1.5">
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
        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          {settles
            ? `At these offsets every surviving assignment agrees on the ${snapshot.target.destination} load.`
            : `No single feasible offset makes every surviving assignment agree on the ${snapshot.target.destination} load.`}
        </p>
      </Panel>

      <Panel
        icon={<Sparkles aria-hidden="true" className="size-4" />}
        iconClass="border-amber-100 from-amber-50 to-orange-50 text-amber-600"
        title="Next observation"
        variants={item}
      >
        <p className="text-xs leading-relaxed text-slate-600">
          Grounded explanation templates and the next-observation question arrive in CP2, validated against the solver.
        </p>
        <span className="mt-3 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
          Template scaffold
        </span>
      </Panel>

      <Panel
        icon={<Clock aria-hidden="true" className="size-4" />}
        iconClass="border-sky-100 from-sky-50 to-cyan-50 text-sky-600"
        title="Constraints"
        variants={item}
      >
        <dl className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Clock offsets</dt>
            <dd className="font-mono font-medium text-slate-900 tabular-nums">{formatOffsets(snapshot.clock.offsets)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Travel window</dt>
            <dd className="font-mono font-medium text-slate-900 tabular-nums">
              {snapshot.travel.min}–{snapshot.travel.max} s
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Calibration</dt>
            <dd className="text-right font-mono font-medium text-slate-900 tabular-nums">{calibrationLabel}</dd>
          </div>
        </dl>
      </Panel>
    </motion.aside>
  )
}
