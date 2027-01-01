import { useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import type { DisplayStatus } from '@/api/contracts'
import { fixtureById } from '@/api/fixtures'
import { STATUS_LABEL, decisionCopy } from '@/lib/decision'
import { feasibleOffsets } from '@/lib/scenarios'
import { formatOffsetRange } from '@/lib/time'
import { missingRequired } from '@/lib/validate'
import { useInvestigation } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { StatusPill } from './StatusPill'

export function DecisionStrip() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const mode = useInvestigation((state) => state.mode)
  const sampleId = useInvestigation((state) => state.sampleId)
  const solveState = useInvestigation((state) => state.solveState)
  const error = useInvestigation((state) => state.error)
  const extraction = useInvestigation((state) => state.extraction)
  const inspectOffset = useInvestigation((state) => state.inspectOffset)
  const openReview = useInvestigation((state) => state.openReview)

  const missing = useMemo(() => missingRequired(reviewed), [reviewed])
  const status: DisplayStatus =
    missing.length > 0 ? 'INCOMPLETE' : (result?.status ?? 'INCOMPLETE')
  const copy = decisionCopy(status, reviewed, result)
  const offsets = result ? feasibleOffsets(result) : []
  const sample = mode === 'sample' ? fixtureById(sampleId) : null

  const announcement = `${STATUS_LABEL[status]}. ${copy.title} ${
    result
      ? `${result.feasibleCount} feasible ${result.feasibleCount === 1 ? 'scenario' : 'scenarios'}, ${result.assignmentCount} ${result.assignmentCount === 1 ? 'assignment' : 'assignments'}.`
      : ''
  }`.trim()

  return (
    <section
      aria-label="Decision"
      className="panel-card px-5 py-4"
    >
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="min-w-[19rem] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={status} />
            <span className="text-[11px] uppercase tracking-[0.1em] text-muted">
              Destination {reviewed.target.destination} · required{' '}
              {reviewed.target.requiredItem}
            </span>
            {solveState === 'pending' ? (
              <Badge tone="accent" icon={<Loader2 aria-hidden className="size-3 animate-spin" />}>
                Updating
              </Badge>
            ) : null}
            {solveState === 'error' ? (
              <Badge tone="rejected">Solve failed</Badge>
            ) : null}
          </div>

          <h1 className="mt-2 text-[26px] font-semibold leading-tight tracking-tight text-ink">
            {copy.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{copy.action}</p>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">Inventory: one-to-one assignment</Badge>
            {reviewed.calibration ? (
              <Badge tone="accent">
                Calibration {formatOffsetRange(reviewed.calibration.offsets)}
              </Badge>
            ) : (
              <Badge tone="muted">No calibration applied</Badge>
            )}
            {reviewed.witness ? (
              <Badge tone="uncertain">Testimony · annotation only</Badge>
            ) : null}
            {reviewed.travel.min !== 4 || reviewed.travel.max !== 11 ? (
              <Badge tone="uncertain">
                Simulated bound {reviewed.travel.min}–{reviewed.travel.max} s
              </Badge>
            ) : null}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-7 gap-y-2.5 sm:grid-cols-4">
          <Metric
            label="Feasible scenarios"
            value={result ? String(result.feasibleCount) : '—'}
            hint={result ? `${result.scenarios.length} enumerated` : 'not solved'}
          />
          <Metric
            label="Assignments"
            value={result ? String(result.assignmentCount) : '—'}
            hint="distinct deliveries"
          />
          <Metric
            label="Feasible offsets"
            value={offsets.length > 0 ? formatOffsetRange(offsets) : 'none'}
            hint={`clock ${formatOffsetRange(reviewed.clock.offsets)}`}
          />
          <Metric
            label="Settles identity"
            value={
              result && result.resolvingOffsets.length > 0
                ? formatOffsetRange(result.resolvingOffsets)
                : 'no single offset'
            }
            hint="agreement across survivors"
          />
        </dl>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line/50 pt-3">
        <p className="text-xs text-muted">
          {sample ? (
            <>
              Sample: <span className="text-ink">{sample.label}</span> · expected{' '}
              {sample.expectation}
            </>
          ) : error ? (
            <span className="text-rejected">{error}</span>
          ) : extraction?.mode === 'cached' ? (
            'Live snapshot · cached extraction replay · solved by the local API.'
          ) : extraction ? (
            'Live snapshot from the reviewed extraction ledger.'
          ) : (
            'Live snapshot · manually reviewed evidence.'
          )}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (
              mode === 'live' &&
              (status === 'INCOMPLETE' ||
                status === 'INCONSISTENT' ||
                solveState === 'error')
            ) {
              openReview()
              return
            }
            if (copy.secondary.startsWith('Inspect') && offsets.length > 0) {
              inspectOffset(offsets[0])
              return
            }
            const target =
              document.getElementById(
                status === 'INCOMPLETE' ? 'evidence-rail' : 'reason-panel',
              ) ?? document.getElementById('scenario-table')
            if (target instanceof HTMLElement) {
              target.scrollIntoView({ block: 'start', behavior: 'smooth' })
              target.focus({ preventScroll: true })
            }
          }}
        >
          {copy.secondary}
        </Button>
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  )
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint: string
}) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-[0.12em] text-muted">
        {label}
      </dt>
      <dd className="tnum font-mono text-sm leading-tight text-ink">{value}</dd>
      <dd className="text-[10px] text-muted">{hint}</dd>
    </div>
  )
}
