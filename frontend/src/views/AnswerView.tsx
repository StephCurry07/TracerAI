import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ListTree } from 'lucide-react'
import { AnswerCard } from '@/components/AnswerCard'
import { ReasonPanel } from '@/components/ReasonPanel'
import { ScenarioTable } from '@/components/ScenarioTable'
import { Timeline } from '@/components/Timeline'
import { Button } from '@/components/ui/Button'
import { useInvestigation } from '@/state/investigation'

type Detail = 'none' | 'scenarios' | 'why'

/**
 * The answer screen: verdict, the one check worth making, the reconstruction,
 * and three doors to the detail. Nothing is removed — the workbench keeps every
 * table, badge and citation.
 */
export function AnswerView() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const openEvidence = useInvestigation((state) => state.openEvidence)
  const reduce = useReducedMotion()
  const [detail, setDetail] = useState<Detail>('none')

  const evidenceCount =
    reviewed.departures.length +
    reviewed.arrivals.length +
    2 + // travel and clock records
    (reviewed.calibration ? 1 : 0) +
    (reviewed.witness ? 1 : 0)

  const toggle = (next: Detail) =>
    setDetail((current) => (current === next ? 'none' : next))

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[1120px] flex-col gap-3 px-6 py-4"
    >
      <AnswerCard onWhy={() => toggle('why')} />

      <Timeline />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => openEvidence()}>
          <ListTree aria-hidden className="size-3.5" />
          Evidence ({evidenceCount})
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-expanded={detail === 'scenarios'}
          onClick={() => toggle('scenarios')}
          disabled={!result}
        >
          {result
            ? `All ${result.scenarios.length} scenarios`
            : 'All scenarios'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-expanded={detail === 'why'}
          onClick={() => toggle('why')}
        >
          Why this verdict
        </Button>
        <span className="ml-auto text-[10px] text-muted">
          Advisory only · never contacts a driver
        </span>
      </div>

      <AnimatePresence initial={false}>
        {detail === 'scenarios' ? (
          <motion.div
            key="scenarios"
            className="overflow-hidden"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <ScenarioTable />
          </motion.div>
        ) : null}
        {detail === 'why' ? (
          <motion.div
            key="why"
            className="overflow-hidden"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <ReasonPanel compact />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  )
}
