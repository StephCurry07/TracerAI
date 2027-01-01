import { useMemo } from 'react'
import { CheckCircle2, CircleSlash, Quote } from 'lucide-react'
import { useInvestigation } from '@/state/investigation'
import {
  groupByAssignment,
  scenarioKey,
  withTargetItems,
} from '@/lib/scenarios'
import { formatOffset, formatOffsetRange } from '@/lib/time'
import { Badge } from './ui/Badge'
import { Panel } from './ui/Panel'

/**
 * Distinct assignments, shown separately from assignment-and-offset scenarios
 * (PRD "What the operator sees"). Two surviving scenarios can support the same
 * delivery, which is why both counts appear in the decision strip.
 */
export function AssignmentCards() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const selected = useInvestigation((state) => state.selectedScenario)
  const inspectedOffset = useInvestigation((state) => state.inspectedOffset)
  const inspectOffset = useInvestigation((state) => state.inspectOffset)
  const selectScenario = useInvestigation((state) => state.selectScenario)

  const groups = useMemo(
    () =>
      result
        ? withTargetItems(groupByAssignment(result), reviewed).sort(
            (a, b) =>
              b.feasibleScenarios.length - a.feasibleScenarios.length ||
              a.label.localeCompare(b.label),
          )
        : [],
    [result, reviewed],
  )

  return (
    <Panel
      title="Assignments"
      hint="One-to-one delivery hypotheses, independent of the clock offset."
      actions={
        result ? (
          <Badge tone="neutral">
            {result.assignmentCount} distinct · {result.feasibleCount} scenarios
          </Badge>
        ) : null
      }
      bodyClassName="p-3"
    >
      {groups.length === 0 ? (
        <p className="text-xs text-muted">No scenarios to compare yet.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {groups.map((group, index) => {
            const possible = group.feasibleScenarios.length > 0
            const supported = group.feasibleScenarios.some(
              (scenario) => scenario.witnessMatch === true,
            )
            const preferredRow =
              group.feasibleScenarios.find(
                (scenario) => scenario.offset === inspectedOffset,
              ) ??
              group.feasibleScenarios[0] ??
              group.scenarios[0]
            const active = group.scenarios.some(
              (scenario) => scenarioKey(scenario) === selected,
            )
            return (
              <li key={group.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (!preferredRow) return
                    inspectOffset(preferredRow.offset)
                    selectScenario(scenarioKey(preferredRow))
                  }}
                  className={`h-full w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-accent/70 bg-accent/10'
                      : 'border-line/60 bg-canvas/40 hover:border-accent/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-[0.1em] text-muted">
                      Assignment {String.fromCharCode(65 + index)}
                    </span>
                    {possible ? (
                      <Badge
                        tone="verified"
                        icon={<CheckCircle2 aria-hidden className="size-3" />}
                      >
                        Feasible
                      </Badge>
                    ) : (
                      <Badge
                        tone="rejected"
                        icon={<CircleSlash aria-hidden className="size-3" />}
                      >
                        Ruled out
                      </Badge>
                    )}
                  </div>
                  <p className="tnum mt-1 font-mono text-[12px] text-ink">
                    {group.label}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {possible ? (
                      <>
                        {group.feasibleScenarios.length} scenario
                        {group.feasibleScenarios.length === 1 ? '' : 's'} at{' '}
                        {formatOffsetRange(group.feasibleOffsets)}
                      </>
                    ) : (
                      <>Rejected at every enumerated offset</>
                    )}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {reviewed.target.destination} van receives{' '}
                    <span className="text-ink">
                      {group.targetItems.length > 0
                        ? group.targetItems.join(' or ')
                        : 'nothing'}
                    </span>
                  </p>
                  {supported ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-uncertain">
                      <Quote aria-hidden className="size-3" />
                      Matches the testimony · annotation only
                    </p>
                  ) : null}
                  {possible && group.rejectedOffsets.length > 0 ? (
                    <p className="mt-1 text-[10px] text-muted">
                      Also enumerated at{' '}
                      {group.rejectedOffsets.map(formatOffset).join(', ')} and
                      rejected
                    </p>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {result && result.scenarios.length > 0 ? (
        <p className="mt-2 text-[10px] text-muted">
          Inspecting {formatOffset(inspectedOffset)} ·{' '}
          {selected ? 'highlighted route' : 'no route highlighted'} · the global
          verdict is unchanged by this preview.
        </p>
      ) : null}
    </Panel>
  )
}
