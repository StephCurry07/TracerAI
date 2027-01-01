import { useMemo } from 'react'
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import type { Scenario } from '@/api/contracts'
import {
  decodeViolation,
  isFeasible,
  scenarioKey,
  targetItemFor,
} from '@/lib/scenarios'
import { formatOffset } from '@/lib/time'
import { useInvestigation } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Panel } from './ui/Panel'

/**
 * Every enumerated scenario, feasible and rejected, kept for inspection
 * (FRONTEND.md §7 "Retain all rejected rows"). Reasons are decoded from the
 * solver's violation codes, never re-derived here.
 */
export function ScenarioTable() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const selected = useInvestigation((state) => state.selectedScenario)
  const inspectOffset = useInvestigation((state) => state.inspectOffset)
  const selectScenario = useInvestigation((state) => state.selectScenario)

  const rows = useMemo(() => {
    if (!result) return []
    return [...result.scenarios].sort(
      (a, b) =>
        a.offset - b.offset ||
        a.legs
          .map((leg) => leg.departureId)
          .join()
          .localeCompare(b.legs.map((leg) => leg.departureId).join()),
    )
  }, [result])

  return (
    <Panel
      title="Candidate scenarios"
      hint="Every enumerated offset and assignment. Rejected rows stay visible with the bound they broke."
      className="min-h-0"
      actions={
        result ? (
          <Badge tone="neutral">
            {result.feasibleCount} feasible / {result.scenarios.length} enumerated
          </Badge>
        ) : null
      }
      bodyClassName="p-0"
    >
      <div
        id="scenario-table"
        tabIndex={-1}
        className="max-h-[22rem] overflow-auto"
      >
        <table className="w-full border-collapse text-left text-xs">
          <caption className="sr-only">
            Enumerated clock offsets and delivery assignments, with solver
            verdict per row and decoded rejection reasons.
          </caption>
          <thead className="sticky top-0 z-10 bg-panel">
            <tr className="border-b border-line/60 text-[10px] uppercase tracking-[0.1em] text-muted">
              <th scope="col" className="px-3 py-2 font-medium">
                Offset
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Assignment
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Legs
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {reviewed.target.destination} receives
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Testimony
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Result
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-muted">
                  No scenarios. Solve the reviewed snapshot to enumerate them.
                </td>
              </tr>
            ) : (
              rows.map((scenario) => (
                <ScenarioRow
                  key={scenarioKey(scenario)}
                  scenario={scenario}
                  selected={scenarioKey(scenario) === selected}
                  onSelect={() => {
                    inspectOffset(scenario.offset)
                    selectScenario(scenarioKey(scenario))
                  }}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function ScenarioRow({
  scenario,
  selected,
  onSelect,
}: {
  scenario: Scenario
  selected: boolean
  onSelect: () => void
}) {
  const reviewed = useInvestigation((state) => state.reviewed)
  const feasible = isFeasible(scenario)
  const item = targetItemFor(scenario, reviewed)
  const reasons = scenario.violations.map((violation) =>
    decodeViolation(violation, scenario, reviewed),
  )

  return (
    <tr
      onClick={onSelect}
      className={`border-b border-line/30 align-top ${
        selected ? 'bg-accent/10' : feasible ? '' : 'bg-canvas/30'
      } cursor-pointer hover:bg-line/20`}
    >
      <th
        scope="row"
        className="tnum whitespace-nowrap px-3 py-2 font-mono text-[11px] font-normal text-ink"
      >
        {formatOffset(scenario.offset)}
      </th>
      <td className="tnum px-3 py-2 font-mono text-[11px] text-muted">
        {scenario.legs
          .map((leg) => `${leg.departureId}→${leg.arrivalId}`)
          .join(' · ')}
      </td>
      <td className="tnum px-3 py-2 font-mono text-[11px] text-muted">
        {scenario.legs.map((leg) => `${leg.seconds} s`).join(' · ')}
      </td>
      <td className="px-3 py-2 text-[11px] text-ink">
        {item ?? <span className="text-muted">does not reach</span>}
      </td>
      <td className="px-3 py-2 text-[11px] text-muted">
        {scenario.witnessMatch === null
          ? '—'
          : scenario.witnessMatch
            ? 'matches'
            : 'contradicts'}
      </td>
      <td className="px-3 py-2">
        {feasible ? (
          <Badge
            tone="verified"
            icon={<CheckCircle2 aria-hidden className="size-3" />}
          >
            Feasible
          </Badge>
        ) : (
          <div className="space-y-1">
            <Badge
              tone="rejected"
              icon={<XCircle aria-hidden className="size-3" />}
            >
              Rejected
            </Badge>
            <ul className="space-y-0.5 text-[10px] text-muted">
              {reasons.map((reason, index) => (
                <li
                  key={`${reason.kind}-${reason.departureId ?? 'clock'}-${index}`}
                  className="flex items-start gap-1"
                >
                  <AlertTriangle
                    aria-hidden
                    className="mt-0.5 size-2.5 shrink-0 text-rejected"
                  />
                  <span>{reason.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </td>
    </tr>
  )
}
