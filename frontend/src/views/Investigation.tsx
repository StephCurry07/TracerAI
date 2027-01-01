import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { RotateCcw } from "lucide-react"

import { LogoMark } from "@/components/Logo"
import { PipelineNav } from "@/components/PipelineNav"
import { SampleSwitcher } from "@/components/SampleSwitcher"
import { Button } from "@/components/ui/button"
import { STATUS_META, TONE_ACCENT } from "@/lib/decision"
import { EASE_OUT } from "@/lib/motion"
import { useInvestigation } from "@/state/investigation"
import { EvidenceStage } from "@/views/stages/EvidenceStage"
import { OverviewStage } from "@/views/stages/OverviewStage"
import { ReasoningStage } from "@/views/stages/ReasoningStage"
import { ScenariosStage } from "@/views/stages/ScenariosStage"
import { TimelineStage } from "@/views/stages/TimelineStage"

export function Investigation() {
  const venue = useInvestigation((state) => state.venue)
  const sourceMode = useInvestigation((state) => state.sourceMode)
  const snapshot = useInvestigation((state) => state.snapshot)
  const result = useInvestigation((state) => state.result)
  const inspectedOffset = useInvestigation((state) => state.inspectedOffset)
  const activeStage = useInvestigation((state) => state.activeStage)
  const loadSample = useInvestigation((state) => state.loadSample)
  const resetVenue = useInvestigation((state) => state.resetVenue)
  const inspectOffset = useInvestigation((state) => state.inspectOffset)
  const setStage = useInvestigation((state) => state.setStage)
  const reduceMotion = useReducedMotion()
  const tone = TONE_ACCENT[STATUS_META[result.status].tone]

  const renderStage = () => {
    switch (activeStage) {
      case "overview":
        return <OverviewStage snapshot={snapshot} result={result} sourceMode={sourceMode} onNavigate={setStage} />
      case "evidence":
        return <EvidenceStage snapshot={snapshot} />
      case "timeline":
        return (
          <TimelineStage
            snapshot={snapshot}
            result={result}
            inspectedOffset={inspectedOffset}
            onInspectOffset={inspectOffset}
          />
        )
      case "scenarios":
        return <ScenariosStage snapshot={snapshot} result={result} />
      case "reasoning":
        return <ReasoningStage snapshot={snapshot} result={result} />
    }
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden text-ink">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_120%_85%_at_50%_-15%,#ffffff_0%,#eef2ff_36%,#f5f3ff_60%,#eff6ff_100%)]" />
        <div className="bg-grid absolute inset-0" />
        <div className="bg-noise absolute inset-0" />
        <motion.div
          className="absolute -top-40 -left-24 size-[560px] rounded-full bg-indigo-400/35 blur-[140px]"
          animate={reduceMotion ? undefined : { x: [0, 36, 0], y: [0, 22, 0], scale: [1, 1.06, 1] }}
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute top-1/4 -right-28 size-[520px] rounded-full bg-sky-400/30 blur-[140px]"
          animate={reduceMotion ? undefined : { x: [0, -28, 0], y: [0, 26, 0] }}
          transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute -bottom-32 left-1/3 size-[480px] rounded-full blur-[150px]"
          animate={{ backgroundColor: tone.glow }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.6 }}
        />
        <div className="absolute inset-x-0 top-0 h-[520px] bg-gradient-to-b from-white/80 via-white/20 to-transparent" />
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-900/[0.06] bg-white/65 backdrop-blur-2xl">
        <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-3 px-5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5">
            <div className="relative">
              <div className="absolute -inset-1 rounded-2xl bg-gradient-to-br from-indigo-500/35 to-sky-400/35 blur-lg" />
              <LogoMark className="relative size-10 drop-shadow-[0_10px_18px_rgba(79,70,229,0.35)]" />
            </div>
            <div className="leading-tight">
              <div className="font-display text-[19px] font-semibold tracking-[-0.03em] text-slate-900">
                Tracer<span className="text-gradient">AI</span>
              </div>
              <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-500/80">
                Van recall investigation
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <SampleSwitcher venue={venue} onSelect={loadSample} />
            <Button
              variant="ghost"
              size="sm"
              onClick={resetVenue}
              className="h-10 gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 text-xs text-slate-600 shadow-sm shadow-slate-900/5 hover:bg-white hover:text-slate-900"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1280px] space-y-5 px-5 py-6 sm:px-6 lg:px-8">
        <PipelineNav activeStage={activeStage} onSelect={setStage} />

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${activeStage}-${venue}`}
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
            transition={{ duration: reduceMotion ? 0 : 0.28, ease: EASE_OUT }}
          >
            {renderStage()}
          </motion.div>
        </AnimatePresence>

        <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pb-4 pt-1 text-[11px] text-slate-400">
          <span>TracerAI · HackOrbit 04 · Problem 04</span>
          <span>Sample mode reads the seven root fixtures · live extraction and solving arrive next</span>
        </footer>
      </main>
    </div>
  )
}
