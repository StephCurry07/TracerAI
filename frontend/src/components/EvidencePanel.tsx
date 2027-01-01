import { motion, useReducedMotion } from "motion/react"
import { Camera, CircleHelp, Clock, MessageSquareQuote, ScanSearch } from "lucide-react"

import type { SolveRequest } from "@/api/contracts"
import { MarkingGlyph } from "@/components/MarkingGlyph"
import { formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"

function IdChip({ id }: { id: string }) {
  return (
    <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
      {id}
    </span>
  )
}

interface EvidencePanelProps {
  snapshot: SolveRequest
}

export function EvidencePanel({ snapshot }: EvidencePanelProps) {
  const reduceMotion = useReducedMotion()
  const { departures, arrivals, witness, calibration, clock } = snapshot

  return (
    <motion.section
      id="evidence"
      aria-label="Evidence"
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.08, ease: EASE_OUT }}
      className="scroll-mt-24"
    >
      <div className="panel-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm">
              <Camera aria-hidden="true" className="size-4" />
            </span>
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900">Evidence</h2>
          </div>
          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Read only</span>
        </div>

        <div className="mt-4">
          <p className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            <span>Desk · Camera A</span>
            <span>Reference</span>
          </p>
          <div className="mt-1 divide-y divide-slate-900/[0.06]">
            {departures.map((departure) => (
              <div key={departure.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600">
                    <MarkingGlyph marking={departure.marking} className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <IdChip id={departure.id} />
                      <span className="truncate text-xs font-semibold text-slate-900">{departure.item}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      <span className="font-medium capitalize text-slate-600">{departure.marking}</span> sticker
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                  {departure.time}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 border-t border-slate-900/[0.06] pt-4">
          <p className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            <span>Dock · Camera B</span>
            <span>Recorded B</span>
          </p>
          <div className="mt-1 divide-y divide-slate-900/[0.06]">
            {arrivals.map((arrival) => (
              <div key={arrival.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                    <CircleHelp aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <IdChip id={arrival.id} />
                      <span className="truncate text-xs font-semibold text-slate-900">{arrival.destination} van</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">Back visible · marking unknown</p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                  {arrival.time}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 border-t border-slate-900/[0.06] pt-4">
          <p className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <MessageSquareQuote aria-hidden="true" className="size-3" />
              Witness
            </span>
            {witness ? <span className="text-amber-600">Soft evidence</span> : null}
          </p>
          {witness ? (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <IdChip id={witness.id} />
                {witness.marking ? (
                  <span className="text-[10px] text-slate-500">marking · {witness.marking}</span>
                ) : null}
                {witness.destination ? (
                  <span className="text-[10px] text-slate-500">destination · {witness.destination}</span>
                ) : null}
              </div>
              <blockquote className="rounded-r-lg border-l-2 border-amber-400/80 bg-amber-50/50 px-3 py-2 text-xs leading-relaxed text-slate-800">
                “{witness.text}”
              </blockquote>
              <p className="text-[10px] text-slate-400">Annotation only · never changes feasibility</p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No witness statement</p>
          )}
        </div>

        <div className="mt-4 border-t border-slate-900/[0.06] pt-4">
          <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
            <Clock aria-hidden="true" className="size-3" />
            Clock & calibration
          </p>
          <div className="mt-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <IdChip id={clock.id} />
                <span className="text-[11px] text-slate-500">Clock range</span>
              </div>
              <span className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                {formatOffsets(clock.offsets)}
              </span>
            </div>
            {calibration ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <IdChip id={calibration.id} />
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <ScanSearch aria-hidden="true" className="size-3" />
                      Calibration
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-indigo-700 tabular-nums">
                    {formatOffsets(calibration.offsets)}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  {calibration.timeA && calibration.timeB
                    ? `Exact flash · A ${calibration.timeA} → B ${calibration.timeB}`
                    : "Blurred range — offsets only"}
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">No calibration applied</p>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  )
}
