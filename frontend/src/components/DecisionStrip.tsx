import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { ArrowRight, CircleCheck, CircleHelp, CircleX, FileQuestion, TriangleAlert } from "lucide-react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { Badge } from "@/components/ui/badge"
import { STATUS_META, TONE_ACCENT, decisionCopy, formatOffsets } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"
import { cn } from "@/lib/utils"

const ICONS = {
  INCOMPLETE: FileQuestion,
  INCONCLUSIVE: CircleHelp,
  VERIFIED: CircleCheck,
  MISROUTED: CircleX,
  INCONSISTENT: TriangleAlert,
} as const

interface DecisionStripProps {
  snapshot: SolveRequest
  result: SolveResult
  sourceMode: "sample" | "live"
}

export function DecisionStrip({ snapshot, result, sourceMode }: DecisionStripProps) {
  const meta = STATUS_META[result.status]
  const tone = TONE_ACCENT[meta.tone]
  const Icon = ICONS[result.status]
  const copy = decisionCopy(snapshot, result)
  const reduceMotion = useReducedMotion()

  return (
    <motion.section
      layout
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.45, ease: EASE_OUT }}
      aria-label="Decision"
      className="relative overflow-hidden rounded-[24px] border border-white/70 bg-white/75 shadow-[0_32px_90px_-46px_rgba(30,41,59,0.45)] backdrop-blur-2xl"
    >
      <div className="animate-gradient-pan absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,#6366f1,#8b5cf6,#0ea5e9,#6366f1)] bg-[length:200%_100%]" />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -right-20 size-96 rounded-full blur-3xl"
        animate={{ backgroundColor: tone.glow }}
        transition={reduceMotion ? { duration: 0 } : { duration: 0.5 }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/50 via-transparent to-indigo-50/40" />

      <div className="relative flex flex-col gap-6 p-6 lg:flex-row lg:items-center lg:justify-between lg:p-7">
        <div className="min-w-0 max-w-2xl space-y-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge
              className={cn(
                "h-7 gap-1.5 border px-3 text-[10px] font-bold uppercase tracking-[0.14em] shadow-sm",
                tone.badge,
              )}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={result.status}
                  initial={reduceMotion ? false : { scale: 0.4, opacity: 0, rotate: -25 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={reduceMotion ? undefined : { scale: 0.4, opacity: 0, rotate: 25 }}
                  transition={{ type: "spring", stiffness: 520, damping: 28 }}
                  className="inline-flex"
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                </motion.span>
              </AnimatePresence>
              {meta.label}
            </Badge>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-indigo-500 opacity-50 motion-reduce:hidden" />
                <span className="relative inline-flex size-1.5 rounded-full bg-indigo-500" />
              </span>
              {sourceMode === "sample" ? "Sample replay · fixture pair" : "Live solve"}
            </span>
          </div>

          <div className="min-h-[2.75rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.h1
                key={`${snapshot.target.destination}-${result.status}-${copy.headline}`}
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: reduceMotion ? 0 : 0.24, ease: EASE_OUT }}
                className="text-balance font-display text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.03em] text-slate-900 sm:text-[2.1rem]"
              >
                {copy.headline}
              </motion.h1>
            </AnimatePresence>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={copy.action}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
              className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px]"
            >
              <span className="font-semibold text-slate-800">{copy.action}</span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                <ArrowRight aria-hidden="true" className="size-4" />
                Next: {meta.secondaryAction}
              </span>
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="flex shrink-0 items-center gap-6 self-start lg:self-center">
          <StatBlock value={result.feasibleCount} label="Feasible scenarios" />
          <div className="h-12 w-px bg-gradient-to-b from-transparent via-slate-200 to-transparent" />
          <StatBlock value={result.assignmentCount} label="Assignments" />
        </div>
      </div>

      <div className="relative flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-slate-900/[0.06] bg-slate-900/[0.02] px-6 py-3.5 text-xs lg:px-7">
        <MetaItem label="Target" value={`${snapshot.target.destination} van → ${snapshot.target.requiredItem}`} />
        <MetaItem
          label="Possible items"
          value={result.possibleItems.length ? result.possibleItems.join(" · ") : "None"}
        />
        <MetaItem label="Resolving offsets" value={formatOffsets(result.resolvingOffsets)} mono />
      </div>
    </motion.section>
  )
}

function StatBlock({ value, label }: { value: number; label: string }) {
  return (
    <div className="text-right">
      <div className="text-gradient font-display text-[2.5rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">
        {value}
      </div>
      <div className="mt-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{label}</div>
    </div>
  )
}

function MetaItem({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">{label}</span>
      <span className={cn("font-medium text-slate-700", mono && "font-mono text-slate-900 tabular-nums")}>
        {value}
      </span>
    </span>
  )
}
