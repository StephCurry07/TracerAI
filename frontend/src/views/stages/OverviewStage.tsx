import { motion, useReducedMotion } from "motion/react"
import { ArrowRight, Camera, Layers, Route, Sparkles } from "lucide-react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { DecisionStrip } from "@/components/DecisionStrip"
import { Button } from "@/components/ui/button"
import { formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"
import type { StageId } from "@/lib/stages"

interface OverviewStageProps {
  snapshot: SolveRequest
  result: SolveResult
  sourceMode: "sample" | "live"
  onNavigate: (stage: StageId) => void
}

export function OverviewStage({ snapshot, result, sourceMode, onNavigate }: OverviewStageProps) {
  const reduceMotion = useReducedMotion()
  const destination = snapshot.target.destination
  const settles = result.resolvingOffsets.length > 0

  const cards = [
    {
      id: "evidence" as const,
      icon: Camera,
      label: "Evidence",
      value: String(snapshot.departures.length + snapshot.arrivals.length),
      detail: `camera records · witness ${snapshot.witness ? "attached" : "none"}`,
    },
    {
      id: "timeline" as const,
      icon: Route,
      label: "Timeline",
      value: String(snapshot.clock.offsets.length),
      detail: `clock offsets · calibration ${snapshot.calibration ? "applied" : "none"}`,
    },
    {
      id: "scenarios" as const,
      icon: Layers,
      label: "Scenarios",
      value: String(result.feasibleCount),
      detail: `feasible of ${result.scenarios.length} · ${result.assignmentCount} assignments`,
    },
    {
      id: "reasoning" as const,
      icon: Sparkles,
      label: "Reasoning",
      value: String(result.resolvingOffsets.length),
      detail: settles ? `${formatOffsets(result.resolvingOffsets)} settle identity` : "no single offset settles identity",
    },
  ]

  const calloutText = settles
    ? `At ${formatOffsets(result.resolvingOffsets)} every surviving assignment agrees on the ${destination} load. Inspect those offsets to see why.`
    : `No single feasible offset settles the ${destination} load yet — direct identity evidence is needed.`

  return (
    <div className="space-y-6">
      <DecisionStrip snapshot={snapshot} result={result} sourceMode={sourceMode} />

      <section aria-label="Investigation pipeline summary" className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500/80">Investigation pipeline</h2>
          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Jump to a stage</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((card, index) => {
            const Icon = card.icon
            return (
              <motion.button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : 0.06 * index, ease: EASE_OUT }}
                className="panel-card group relative flex flex-col gap-4 overflow-hidden p-5 text-left transition-all duration-300 hover:-translate-y-1 hover:border-indigo-200/80 hover:shadow-[0_28px_60px_-30px_rgba(79,70,229,0.35)]"
              >
                <div className="pointer-events-none absolute -right-10 -top-10 size-28 rounded-full bg-indigo-400/10 blur-2xl transition-all duration-300 group-hover:bg-indigo-400/20" />
                <div className="flex items-center justify-between">
                  <span className="grid size-9 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 text-slate-300 transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-indigo-500"
                  />
                </div>
                <div>
                  <div className="font-display text-[2rem] font-semibold leading-none tracking-[-0.04em] text-slate-900 tabular-nums">
                    {card.value}
                  </div>
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    {card.label}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">{card.detail}</p>
                </div>
              </motion.button>
            )
          })}
        </div>
      </section>

      <motion.section
        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : 0.24, ease: EASE_OUT }}
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-6 text-white shadow-[0_30px_80px_-36px_rgba(79,70,229,0.65)] sm:p-7"
      >
        <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-white/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-sky-400/25 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[9px] font-bold uppercase tracking-[0.16em] text-white/85">
              <Sparkles aria-hidden="true" className="size-3.5" />
              Next observation
            </div>
            <h2 className="font-display text-[1.35rem] font-semibold tracking-[-0.02em] sm:text-[1.55rem]">
              What would settle the {destination} load?
            </h2>
            <p className="text-sm leading-relaxed text-white/80">{calloutText}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onNavigate("timeline")}
            className="h-10 shrink-0 gap-2 border border-white/25 bg-white/15 px-4 text-xs font-semibold text-white shadow-none hover:bg-white/25"
          >
            Inspect timeline
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </motion.section>
    </div>
  )
}
