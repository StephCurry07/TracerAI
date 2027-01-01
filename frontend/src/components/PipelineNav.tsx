import { motion, useReducedMotion } from "motion/react"
import { Camera, Layers, LayoutDashboard, Route, Sparkles } from "lucide-react"

import { STAGES, type StageId } from "@/lib/stages"
import { cn } from "@/lib/utils"

const ICONS: Record<StageId, typeof Camera> = {
  overview: LayoutDashboard,
  evidence: Camera,
  timeline: Route,
  scenarios: Layers,
  reasoning: Sparkles,
}

interface PipelineNavProps {
  activeStage: StageId
  onSelect: (stage: StageId) => void
}

export function PipelineNav({ activeStage, onSelect }: PipelineNavProps) {
  const reduceMotion = useReducedMotion()

  return (
    <nav aria-label="Investigation pipeline" className="panel-card overflow-x-auto p-1.5">
      <ol className="flex min-w-[760px] items-stretch gap-1">
        {STAGES.map((stage) => {
          const active = stage.id === activeStage
          const Icon = ICONS[stage.id]
          return (
            <li key={stage.id} className="relative flex-1">
              <button
                type="button"
                onClick={() => onSelect(stage.id)}
                aria-current={active ? "step" : undefined}
                className="group relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/15"
              >
                {active ? (
                  <motion.span
                    layoutId="pipeline-active"
                    className="absolute inset-0 rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 shadow-lg shadow-indigo-500/25"
                    transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <span
                  className={cn(
                    "relative z-10 grid size-8 shrink-0 place-items-center rounded-lg border transition-colors",
                    active
                      ? "border-white/25 bg-white/15 text-white"
                      : "border-slate-200/90 bg-white text-slate-500 group-hover:border-indigo-200 group-hover:text-indigo-600",
                  )}
                >
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="relative z-10 min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono text-[9px] font-bold",
                        active ? "text-white/65" : "text-slate-400",
                      )}
                    >
                      {stage.step}
                    </span>
                    <span className={cn("truncate text-[13px] font-semibold", active ? "text-white" : "text-slate-800")}>
                      {stage.label}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 hidden truncate text-[10px] xl:block",
                      active ? "text-white/70" : "text-slate-400",
                    )}
                  >
                    {stage.blurb}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
