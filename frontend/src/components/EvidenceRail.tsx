import { motion, useReducedMotion, type Variants } from "motion/react"
import { Camera, Clock, MessageSquareQuote } from "lucide-react"
import type { ReactNode } from "react"

import type { SolveRequest } from "@/api/contracts"
import { formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"
import { cn } from "@/lib/utils"

function EvidenceId({ id }: { id: string }) {
  return (
    <span className="rounded-md border border-slate-200/90 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
      {id}
    </span>
  )
}

function RailCard({
  icon,
  iconClass,
  title,
  meta,
  children,
  variants,
}: {
  icon: ReactNode
  iconClass: string
  title: string
  meta?: string
  children: ReactNode
  variants: Variants
}) {
  return (
    <motion.div variants={variants} className="panel-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={cn("grid size-8 place-items-center rounded-xl border bg-gradient-to-br shadow-sm", iconClass)}>
            {icon}
          </span>
          <h3 className="font-display text-[13px] font-semibold tracking-[-0.01em] text-slate-900">{title}</h3>
        </div>
        {meta ? <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">{meta}</span> : null}
      </div>
      <div className="mt-3.5">{children}</div>
    </motion.div>
  )
}

interface EvidenceRailProps {
  snapshot: SolveRequest
}

export function EvidenceRail({ snapshot }: EvidenceRailProps) {
  const reduceMotion = useReducedMotion()
  const { departures, arrivals, witness, calibration, clock } = snapshot

  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduceMotion ? 0 : 0.06, delayChildren: 0.1 } },
  }
  const item: Variants = {
    hidden: reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT } },
  }

  return (
    <motion.aside variants={container} initial="hidden" animate="show" aria-label="Evidence" className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500/80">Evidence</h2>
        <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Sample · read only</span>
      </div>

      <RailCard
        icon={<Camera aria-hidden="true" className="size-4" />}
        iconClass="border-indigo-100 from-indigo-50 to-violet-50 text-indigo-600"
        title="Observations"
        meta="2 desk · 2 dock"
        variants={item}
      >
        <div className="space-y-1">
          <p className="px-2 pb-1 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Desk · Camera A
          </p>
          {departures.map((departure) => (
            <div
              key={departure.id}
              className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-slate-900/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <EvidenceId id={departure.id} />
                <span className="truncate text-xs text-slate-600">
                  <span className="font-semibold capitalize text-slate-900">{departure.marking}</span>
                  <span className="mx-1 text-slate-300">→</span>
                  {departure.item}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">{departure.time}</span>
            </div>
          ))}
        </div>
        <div className="my-3 h-px bg-slate-900/[0.06]" />
        <div className="space-y-1">
          <p className="px-2 pb-1 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Dock · Camera B
          </p>
          {arrivals.map((arrival) => (
            <div
              key={arrival.id}
              className="flex items-start justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-slate-900/[0.03]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <EvidenceId id={arrival.id} />
                  <span className="text-xs font-semibold text-slate-900">{arrival.destination} van</span>
                </div>
                <p className="mt-1 pl-1 text-[10px] text-slate-400">Back visible · marking unknown</p>
              </div>
              <span className="shrink-0 pt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                {arrival.time}
              </span>
            </div>
          ))}
        </div>
      </RailCard>

      <RailCard
        icon={<MessageSquareQuote aria-hidden="true" className="size-4" />}
        iconClass="border-amber-100 from-amber-50 to-orange-50 text-amber-600"
        title="Witness"
        meta={witness ? "Soft evidence" : undefined}
        variants={item}
      >
        {witness ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <EvidenceId id={witness.id} />
              <span className="text-[10px] font-medium text-slate-400">Annotation only</span>
            </div>
            <blockquote className="rounded-r-xl border-l-2 border-amber-400/80 bg-amber-50/50 px-3 py-2 text-xs leading-relaxed text-slate-700">
              “{witness.text}”
            </blockquote>
          </div>
        ) : (
          <p className="text-xs text-slate-400">No witness statement</p>
        )}
      </RailCard>

      <RailCard
        icon={<Clock aria-hidden="true" className="size-4" />}
        iconClass="border-sky-100 from-sky-50 to-cyan-50 text-sky-600"
        title="Clock & calibration"
        variants={item}
      >
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-2.5 py-2">
            <EvidenceId id={clock.id} />
            <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
              {formatOffsets(clock.offsets)}
            </span>
          </div>
          {calibration ? (
            <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <EvidenceId id={calibration.id} />
                <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                  {formatOffsets(calibration.offsets)}
                </span>
              </div>
              <p className="mt-1.5 pl-0.5 text-[10px] text-slate-500">
                {calibration.timeA && calibration.timeB
                  ? `Exact flash · A ${calibration.timeA} · B ${calibration.timeB}`
                  : "Blurred calibration range"}
              </p>
            </div>
          ) : (
            <p className="px-2 text-[11px] text-slate-400">No calibration applied</p>
          )}
        </div>
      </RailCard>
    </motion.aside>
  )
}
