import { motion, useReducedMotion } from "motion/react"
import { Camera, CircleHelp, Clock, MessageSquareQuote, ScanSearch } from "lucide-react"

import type { SolveRequest } from "@/api/contracts"
import { MarkingGlyph } from "@/components/MarkingGlyph"
import { StageHeader } from "@/components/StageHeader"
import { EASE_OUT } from "@/lib/motion"

interface EvidenceStageProps {
  snapshot: SolveRequest
}

function IdChip({ id }: { id: string }) {
  return (
    <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
      {id}
    </span>
  )
}

function OffsetChips({ offsets }: { offsets: number[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {offsets.map((offset) => (
        <span
          key={offset}
          className="rounded-lg border border-indigo-200/80 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 tabular-nums"
        >
          +{offset} s
        </span>
      ))}
    </div>
  )
}

export function EvidenceStage({ snapshot }: EvidenceStageProps) {
  const reduceMotion = useReducedMotion()
  const { departures, arrivals, witness, calibration, clock } = snapshot

  const sectionMotion = (index: number) => ({
    initial: reduceMotion ? false : { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.05 * index, ease: EASE_OUT },
  })

  return (
    <div className="space-y-6">
      <StageHeader
        step="02"
        eyebrow="Evidence"
        title="What the cameras and witness establish"
        description="Desk and dock observations stay separate from soft testimony. Unknown dock markings remain null until a reviewer confirms them."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <motion.section {...sectionMotion(0)} className="panel-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm">
                <Camera aria-hidden="true" className="size-4" />
              </span>
              <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
                Desk · Camera A
              </h2>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Reference clock</span>
          </div>

          <div className="mt-4 divide-y divide-slate-900/[0.06]">
            {departures.map((departure) => (
              <div key={departure.id} className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-0">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm">
                    <MarkingGlyph marking={departure.marking} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <IdChip id={departure.id} />
                      <span className="text-sm font-semibold text-slate-900">{departure.item}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      <span className="font-medium capitalize text-slate-700">{departure.marking}</span> sticker →
                      inventory item
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-[15px] font-semibold text-slate-900 tabular-nums">
                    {departure.time}
                  </div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    Leaves desk
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.section>

        <motion.section {...sectionMotion(1)} className="panel-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-xl border border-sky-100 bg-gradient-to-br from-sky-50 to-cyan-50 text-sky-600 shadow-sm">
                <Camera aria-hidden="true" className="size-4" />
              </span>
              <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
                Dock · Camera B
              </h2>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Recorded clock B</span>
          </div>

          <div className="mt-4 divide-y divide-slate-900/[0.06]">
            {arrivals.map((arrival) => (
              <div key={arrival.id} className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-0">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                    <CircleHelp aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <IdChip id={arrival.id} />
                      <span className="text-sm font-semibold text-slate-900">{arrival.destination} van</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Back visible · marking unknown</p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-[15px] font-semibold text-slate-900 tabular-nums">{arrival.time}</div>
                  <div className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    Recorded at dock
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <motion.section {...sectionMotion(2)} className="panel-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-50 text-amber-600 shadow-sm">
                <MessageSquareQuote aria-hidden="true" className="size-4" />
              </span>
              <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">Witness</h2>
            </div>
            {witness ? (
              <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-amber-600">Soft evidence</span>
            ) : null}
          </div>

          {witness ? (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <IdChip id={witness.id} />
                {witness.marking ? (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">
                    marking · {witness.marking}
                  </span>
                ) : null}
                {witness.destination ? (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">
                    destination · {witness.destination}
                  </span>
                ) : null}
              </div>
              <blockquote className="rounded-r-xl border-l-2 border-amber-400/80 bg-amber-50/50 px-4 py-3 text-[15px] leading-relaxed text-slate-800">
                “{witness.text}”
              </blockquote>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Soft evidence annotates compatibility only — it never changes feasibility.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-1">
              <p className="text-sm font-medium text-slate-600">No witness statement</p>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Soft testimony can annotate scenarios, never change feasibility.
              </p>
            </div>
          )}
        </motion.section>

        <motion.section {...sectionMotion(3)} className="panel-card p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-xl border border-sky-100 bg-gradient-to-br from-sky-50 to-cyan-50 text-sky-600 shadow-sm">
                <Clock aria-hidden="true" className="size-4" />
              </span>
              <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
                Clock & calibration
              </h2>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">One shared offset</span>
          </div>

          <div className="mt-4 divide-y divide-slate-900/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1">
              <div className="flex items-center gap-2">
                <Clock aria-hidden="true" className="size-3.5 text-slate-400" />
                <span className="text-xs font-semibold text-slate-800">Clock range</span>
                <IdChip id={clock.id} />
              </div>
              <OffsetChips offsets={clock.offsets} />
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3 py-3.5 last:pb-0">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ScanSearch aria-hidden="true" className="size-3.5 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-800">Calibration</span>
                  {calibration ? <IdChip id={calibration.id} /> : null}
                </div>
                <p className="text-[11px] text-slate-500">
                  {calibration
                    ? calibration.timeA && calibration.timeB
                      ? `Exact flash · A ${calibration.timeA} → B ${calibration.timeB}`
                      : "Blurred range — offsets only, no exact second"
                    : "No calibration applied"}
                </p>
              </div>
              {calibration ? (
                <OffsetChips offsets={calibration.offsets} />
              ) : (
                <span className="text-xs text-slate-400">None</span>
              )}
            </div>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
            Positive offset means Camera B runs ahead of Camera A. Calibration narrows the clock set by intersection.
          </p>
        </motion.section>
      </div>
    </div>
  )
}
