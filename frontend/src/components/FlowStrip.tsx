import { ArrowRight, Camera, Flag, Route, Split } from "lucide-react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { STATUS_META, TONE_ACCENT } from "@/lib/decision"
import { cn } from "@/lib/utils"

interface FlowStripProps {
  snapshot: SolveRequest
  result: SolveResult
}

export function FlowStrip({ snapshot, result }: FlowStripProps) {
  const meta = STATUS_META[result.status]
  const tone = TONE_ACCENT[meta.tone]
  const decisionDetail =
    result.status === "VERIFIED"
      ? "do not recall"
      : result.status === "MISROUTED"
        ? "recall the van"
        : result.status === "INCONCLUSIVE"
          ? "seek one more observation"
          : result.status === "INCONSISTENT"
            ? "review constraints"
            : "review missing evidence"

  const steps = [
    {
      id: "evidence",
      step: "01",
      label: "Evidence",
      detail: `${snapshot.departures.length + snapshot.arrivals.length} camera records · witness ${snapshot.witness ? "attached" : "none"}`,
      icon: Camera,
    },
    {
      id: "timeline",
      step: "02",
      label: "Reconstruct",
      detail: `${snapshot.clock.offsets.length} clock offsets · calibration ${snapshot.calibration ? "applied" : "none"}`,
      icon: Route,
    },
    {
      id: "scenarios",
      step: "03",
      label: "Compare",
      detail: `${result.feasibleCount} of ${result.scenarios.length} routes survive · ${result.assignmentCount} assignments`,
      icon: Split,
    },
    {
      id: "reasoning",
      step: "04",
      label: "Decide",
      detail: `${meta.label.toLowerCase()} · ${decisionDetail}`,
      icon: Flag,
      toneDot: tone.dot,
    },
  ]

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <nav aria-label="Investigation flow">
      <ol className="flex items-center gap-1 overflow-x-auto px-1">
        {steps.map((item, index) => {
          const Icon = item.icon
          return (
            <li key={item.id} className="flex min-w-0 flex-1 items-center gap-1">
              <button
                type="button"
                onClick={() => scrollTo(item.id)}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-white/60"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-600 shadow-sm transition-shadow group-hover:shadow-md group-hover:shadow-indigo-500/10">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[9px] font-bold text-slate-400">{item.step}</span>
                    <span className="text-[13px] font-semibold text-slate-900">{item.label}</span>
                    {item.toneDot ? (
                      <span className={cn("size-1.5 rounded-full", item.toneDot)} />
                    ) : null}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-slate-500">{item.detail}</span>
                </span>
              </button>
              {index < steps.length - 1 ? (
                <ArrowRight aria-hidden="true" className="hidden size-3.5 shrink-0 text-slate-300 sm:block" />
              ) : null}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
