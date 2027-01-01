import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Lightbulb, Quote, TriangleAlert } from 'lucide-react'
import { fallbackClaims } from '@/lib/fallbackExplanation'
import { nextObservation } from '@/lib/nextObservation'
import { feasibleOffsets } from '@/lib/scenarios'
import { formatOffsetRange } from '@/lib/time'
import { useInvestigation } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Panel } from './ui/Panel'

/**
 * Grounded reasoning: claims with clickable evidence IDs, plus the one
 * observation worth asking for (FRONTEND.md §9).
 *
 * `compact` is the answer view's "Why?" panel: two statements, the rest one
 * click away. The full list is what the workbench shows.
 */
export function ReasonPanel({ compact = false }: { compact?: boolean }) {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const explanation = useInvestigation((state) => state.explanation)
  const explainState = useInvestigation((state) => state.explainState)
  const mode = useInvestigation((state) => state.mode)
  const viewMode = useInvestigation((state) => state.view)
  const selectEvidence = useInvestigation((state) => state.selectEvidence)
  const openEvidence = useInvestigation((state) => state.openEvidence)
  const [showAll, setShowAll] = useState(false)

  const claims = useMemo(() => {
    if (explanation) return explanation.claims
    if (!result) return []
    return fallbackClaims(reviewed, result)
  }, [explanation, reviewed, result])

  const visible = compact && !showAll ? claims.slice(0, 2) : claims
  const hidden = claims.length - visible.length
  const step = result ? nextObservation(reviewed, result) : null

  const source = explanation
    ? explanation.mode === 'validated'
      ? 'Validated'
      : 'Template'
    : mode === 'sample'
      ? 'Template · replay'
      : 'Template · fallback'

  const cite = (id: string) => {
    if (viewMode === 'answer') openEvidence(id)
    else selectEvidence(id)
  }

  return (
    <Panel
      id="reason-panel"
      title="Why this verdict"
      hint="Each sentence comes from the solver and cites its evidence."
      actions={<Badge tone="accent">{source}</Badge>}
      className="min-h-0"
      bodyClassName={compact ? 'p-3.5' : 'p-3.5'}
    >
      {claims.length === 0 ? (
        <p className="text-xs text-muted">
          No explanation yet. Solve the reviewed snapshot to generate one.
        </p>
      ) : (
        <ol className="space-y-2.5">
          {visible.map((claim, index) => (
            <li key={`${index}-${claim.text.slice(0, 24)}`}>
              <p className="text-[12px] leading-snug text-ink">{claim.text}</p>
              {claim.evidenceIds.length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {claim.evidenceIds.map((id) => (
                    <button
                      key={`${index}-${id}`}
                      type="button"
                      onClick={() => cite(id)}
                      className="tnum rounded border border-line/70 px-1.5 py-0.5 font-mono text-[10px] text-focus hover:border-accent/70 hover:bg-accent/10"
                      title={`Inspect ${id} in the evidence ledger`}
                    >
                      [{id}]
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-2 flex items-center gap-1 text-[11px] text-focus hover:underline"
        >
          <ChevronDown aria-hidden className="size-3" />
          Show the other {hidden} statement{hidden === 1 ? '' : 's'}
        </button>
      ) : null}
      {compact && showAll && claims.length > 2 ? (
        <button
          type="button"
          onClick={() => setShowAll(false)}
          className="mt-2 flex items-center gap-1 text-[11px] text-muted hover:text-ink"
        >
          <ChevronUp aria-hidden className="size-3" />
          Show less
        </button>
      ) : null}

      {explainState === 'error' ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-uncertain/40 bg-uncertain/5 px-2 py-1.5 text-[10px] text-uncertain">
          <TriangleAlert aria-hidden className="mt-0.5 size-3 shrink-0" />
          The explain route failed. Showing the deterministic template, which
          cannot drift from the solver.
        </p>
      ) : null}

      {!compact && step ? (
        <div className="mt-3 rounded-lg border border-accent/40 bg-accent/5 px-2.5 py-2">
          <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-focus">
            <Lightbulb aria-hidden className="size-3" />
            Next observation
          </p>
          <p className="mt-1 text-[12px] leading-snug text-ink">{step.question}</p>
          {step.answer ? (
            <p className="mt-1 text-[11px] leading-snug text-muted">{step.answer}</p>
          ) : null}
        </div>
      ) : null}

      {reviewed.witness ? (
        <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-line/60 px-2.5 py-2">
          <Quote aria-hidden className="mt-0.5 size-3 shrink-0 text-uncertain" />
          <div>
            <p className="text-[11px] leading-snug text-ink">
              “{reviewed.witness.text}”
            </p>
            <p className="mt-0.5 text-[10px] text-muted">
              Testimony from {reviewed.witness.id} · annotates routes, never
              changes feasibility.
            </p>
          </div>
        </div>
      ) : null}

      {!compact ? (
        <div className="mt-3 space-y-1 border-t border-line/50 pt-2">
          <p className="text-[10px] leading-snug text-muted">
            No probability or expected cost is shown: the brief gives no priors,
            costs or deadlines, so waiting is never claimed to be optimal.
          </p>
          <p className="text-[10px] text-muted">
            Feasible offsets:{' '}
            {result ? formatOffsetRange(feasibleOffsets(result)) : '—'} ·
            calibrated clock:{' '}
            {reviewed.calibration
              ? formatOffsetRange(reviewed.calibration.offsets)
              : 'none'}
          </p>
        </div>
      ) : null}
    </Panel>
  )
}
