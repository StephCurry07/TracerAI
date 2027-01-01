import { useMemo } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Loader2 } from 'lucide-react'
import { deriveStatus, decisionCopy, scaleLine } from '@/lib/decision'
import { nextObservation } from '@/lib/nextObservation'
import { missingRequired } from '@/lib/validate'
import { useInvestigation } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { StatusPill } from './StatusPill'

/**
 * The answer screen's whole message: verdict, what to do, how thin the evidence
 * is, and the single check that would change it. Everything else is one click
 * below (evidence, scenarios, full reasoning).
 */
export function AnswerCard({ onWhy }: { onWhy: () => void }) {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const solveState = useInvestigation((state) => state.solveState)
  const error = useInvestigation((state) => state.error)
  const reduce = useReducedMotion()

  const missing = useMemo(() => missingRequired(reviewed), [reviewed])
  const status = deriveStatus(reviewed, result, missing.length)
  const copy = decisionCopy(status, reviewed, result)
  const step = result ? nextObservation(reviewed, result) : null

  const announcement = `${copy.title} ${copy.action}`

  return (
    <section
      aria-label="Decision"
      className="rounded-xl border border-line/60 bg-panel px-6 py-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusPill status={status} />
        <span className="text-[11px] uppercase tracking-[0.1em] text-muted">
          Required at {reviewed.target.destination}:{' '}
          <span className="normal-case tracking-normal text-muted">
            {reviewed.target.requiredItem}
          </span>
        </span>
        {solveState === 'pending' ? (
          <Badge
            tone="accent"
            icon={<Loader2 aria-hidden className="size-3 animate-spin" />}
          >
            Updating
          </Badge>
        ) : null}
        {solveState === 'error' ? <Badge tone="rejected">Solve failed</Badge> : null}
      </div>

      <motion.h1
        key={status}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="mt-2.5 max-w-3xl text-[27px] font-semibold leading-tight tracking-tight text-ink"
      >
        {copy.title}
      </motion.h1>
      <p className="mt-1 text-sm text-muted">{copy.action}</p>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="tnum font-mono text-[11px] text-muted">
          {scaleLine(result)}
        </p>
        <Button size="sm" variant="ghost" onClick={onWhy}>
          Why?
        </Button>
      </div>

      {step && status !== 'VERIFIED' ? (
        <div className="mt-1 rounded-lg border border-accent/30 bg-accent/5 px-3.5 py-2.5">
          <p className="text-[10px] uppercase tracking-[0.12em] text-focus">
            Next check
          </p>
          <p className="mt-0.5 text-[13px] leading-snug text-ink">
            {step.question}
          </p>
        </div>
      ) : (
        <p className="mt-1 text-[12px] text-verified">
          {step ? step.question : error ?? 'Waiting for the reviewed snapshot.'}
        </p>
      )}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  )
}
