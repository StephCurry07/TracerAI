import { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Play } from 'lucide-react'
import type { Scenario } from '@/api/contracts'
import {
  PAD_X,
  domainFor,
  routePath,
  routePointAt,
  ticksFor,
  xAt,
} from '@/lib/timeline'
import {
  arrivalById,
  departureById,
  isFeasible,
  scenarioKey,
} from '@/lib/scenarios'
import { clock, corrected, formatOffset, trySeconds } from '@/lib/time'
import { useAnimatedNumber } from '@/lib/useAnimatedNumber'
import { useInvestigation } from '@/state/investigation'
import { Button } from './ui/Button'
import { Panel } from './ui/Panel'

const WIDTH = 980
const HEIGHT = 258
const AXIS_Y = 34
const DESK_Y = 104
const DOCK_Y = 198

export function Timeline() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const result = useInvestigation((state) => state.result)
  const inspectedOffset = useInvestigation((state) => state.inspectedOffset)
  const inspectedRow = useInvestigation((state) => state.selectedScenario)
  const inspectOffset = useInvestigation((state) => state.inspectOffset)
  const selectScenario = useInvestigation((state) => state.selectScenario)
  const reduce = useReducedMotion()

  // Dragging follows the pointer; a stepped change eases over 260 ms.
  const [dragging, setDragging] = useState(false)
  const [replayKey, setReplayKey] = useState(0)
  const displayOffset = useAnimatedNumber(inspectedOffset, {
    duration: 0.26,
    enabled: !dragging,
  })

  const domain = useMemo(() => domainFor(reviewed, result), [reviewed, result])
  const ticks = useMemo(() => ticksFor(domain), [domain])
  const hasValidTimes = useMemo(
    () =>
      reviewed.departures.some(
        (departure) => trySeconds(departure.time) !== null,
      ) ||
      reviewed.arrivals.some((arrival) => trySeconds(arrival.time) !== null),
    [reviewed],
  )

  const inspectable = useMemo(() => {
    const offsets = new Set<number>()
    result?.scenarios.forEach((scenario) => offsets.add(scenario.offset))
    if (offsets.size === 0) reviewed.clock.offsets.forEach((value) => offsets.add(value))
    return [...offsets].sort((a, b) => a - b)
  }, [result, reviewed.clock.offsets])

  const rows = useMemo(
    () =>
      (result?.scenarios ?? []).filter(
        (scenario) => scenario.offset === inspectedOffset,
      ),
    [result, inspectedOffset],
  )

  const selectedFeasible = useMemo(() => {
    const chosen = rows.find((scenario) => scenarioKey(scenario) === inspectedRow)
    if (chosen && isFeasible(chosen)) return chosen
    return rows.find(isFeasible) ?? null
  }, [rows, inspectedRow])

  const contiguous =
    inspectable.length > 1 &&
    inspectable.every(
      (value, index) => index === 0 || value === inspectable[index - 1] + 1,
    )

  return (
    <Panel
      title="Reconstruction"
      hint="Desk clock above, loading camera corrected below."
      actions={
        <Button
          size="sm"
          variant="outline"
          disabled={!selectedFeasible}
          onClick={() => setReplayKey((key) => key + 1)}
          title={
            selectedFeasible
              ? 'Replay this route (animation only, no new solve)'
              : 'No feasible route to replay at this offset'
          }
        >
          <Play aria-hidden className="size-3" />
          Replay
        </Button>
      }
      bodyClassName="p-0"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line/40 px-3.5 py-2">
        <span className="text-[10px] uppercase tracking-[0.12em] text-muted">
          Clock offset
        </span>
        {contiguous ? (
          <input
            type="range"
            className="offset-range h-1 w-40 cursor-pointer"
            min={inspectable[0]}
            max={inspectable[inspectable.length - 1]}
            step={1}
            value={inspectedOffset}
            aria-label="Inspected clock offset in seconds"
            aria-valuetext={formatOffset(inspectedOffset)}
            title={`${formatOffset(inspectable[0])} to ${formatOffset(
              inspectable[inspectable.length - 1],
            )}`}
            onPointerDown={() => setDragging(true)}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            onBlur={() => setDragging(false)}
            onChange={(event) => inspectOffset(Number(event.target.value))}
          />
        ) : (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Inspected clock offset">
            {inspectable.map((offset) => (
              <button
                key={offset}
                type="button"
                aria-pressed={offset === inspectedOffset}
                onClick={() => inspectOffset(offset)}
                className={
                  offset === inspectedOffset
                    ? 'tnum rounded-md border border-accent/70 bg-accent/15 px-2 py-0.5 font-mono text-[11px] text-focus'
                    : 'tnum rounded-md border border-line/60 px-2 py-0.5 font-mono text-[11px] text-muted hover:text-ink'
                }
              >
                {formatOffset(offset)}
              </button>
            ))}
          </div>
        )}
        <span className="tnum font-mono text-xs text-ink">
          {formatOffset(inspectedOffset)}
        </span>
        <span className="ml-auto text-[10px] text-muted">
          Preview only · the verdict is unchanged
        </span>
      </div>

      <figure className="m-0 pb-2 pt-1">
        {!hasValidTimes ? (
          <p className="px-4 py-8 text-center text-xs text-muted">
            Waiting for reviewed timestamps before drawing the reconstruction.
          </p>
        ) : (
        /* Narrow windows scroll the plot instead of shrinking the labels. */
        <div className="overflow-x-auto px-3">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="h-auto w-full min-w-[640px]"
            role="img"
            aria-labelledby="timeline-title timeline-desc"
          >
          <title id="timeline-title">
            Desk departures and loading-camera arrivals at{' '}
            {formatOffset(inspectedOffset)}
          </title>
          <desc id="timeline-desc">
            Desk events appear at their recorded times. Loading events appear at
            their recorded time corrected by the inspected offset. Curves are
            possible reconstructions of walking routes, not filmed movement.
          </desc>

          {ticks.map((tick) => {
            const x = xAt(tick, domain, WIDTH)
            return (
              <g key={`tick-${tick}`}>
                <line
                  x1={x}
                  y1={AXIS_Y + 8}
                  x2={x}
                  y2={DOCK_Y + 10}
                  stroke="var(--color-line)"
                  strokeOpacity={0.35}
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={AXIS_Y - 4}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--color-muted)"
                  fontFamily="var(--font-mono)"
                >
                  {clock(tick)}
                </text>
              </g>
            )
          })}

          <text x={12} y={DESK_Y - 34} fontSize={10} fill="var(--color-muted)">
            DESK · reference clock
          </text>
          <line
            x1={PAD_X - 12}
            y1={DESK_Y}
            x2={WIDTH - PAD_X + 12}
            y2={DESK_Y}
            stroke="var(--color-line)"
            strokeOpacity={0.5}
          />
          <text x={12} y={DOCK_Y + 40} fontSize={10} fill="var(--color-muted)">
            LOADING · corrected
          </text>
          <line
            x1={PAD_X - 12}
            y1={DOCK_Y}
            x2={WIDTH - PAD_X + 12}
            y2={DOCK_Y}
            stroke="var(--color-line)"
            strokeOpacity={0.5}
          />

          {rows.map((scenario) => (
            <ScenarioRoutes
              key={scenarioKey(scenario)}
              scenario={scenario}
              domain={domain}
              displayOffset={displayOffset}
              selected={scenarioKey(scenario) === inspectedRow}
              replay={selectedFeasible !== null && scenarioKey(scenario) === scenarioKey(selectedFeasible)}
              replayKey={replayKey}
              onSelect={() => selectScenario(scenarioKey(scenario))}
            />
          ))}

          {reviewed.departures.map((departure) => {
            const value = trySeconds(departure.time)
            if (value === null) return null
            const x = xAt(value, domain, WIDTH)
            return (
              <g key={departure.id}>
                <circle
                  cx={x}
                  cy={DESK_Y}
                  r={5}
                  fill="var(--color-ink)"
                  stroke="var(--color-canvas)"
                  strokeWidth={1.5}
                />
                <text
                  x={x}
                  y={DESK_Y - 22}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--color-ink)"
                  fontFamily="var(--font-mono)"
                >
                  {departure.id} · {departure.time}
                </text>
                <text
                  x={x}
                  y={DESK_Y - 9}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--color-muted)"
                >
                  {departure.marking || 'marking unknown'} →{' '}
                  {departure.item || 'item unconfirmed'}
                </text>
              </g>
            )
          })}

          {reviewed.arrivals.map((arrival) => {
            const value = trySeconds(arrival.time)
            if (value === null) return null
            const x = xAt(value - displayOffset, domain, WIDTH)
            const isTarget =
              arrival.destination === reviewed.target.destination
            return (
              <g key={arrival.id}>
                <rect
                  x={x - 4.5}
                  y={DOCK_Y - 4.5}
                  width={9}
                  height={9}
                  fill="var(--color-muted)"
                  stroke="var(--color-canvas)"
                  strokeWidth={1.5}
                  transform={`rotate(45 ${x} ${DOCK_Y})`}
                />
                <text
                  x={x}
                  y={DOCK_Y + 20}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--color-ink)"
                  fontFamily="var(--font-mono)"
                >
                  {arrival.id} · {corrected(arrival.time, inspectedOffset)} (
                  {formatOffset(inspectedOffset)})
                </text>
                <text
                  x={x}
                  y={DOCK_Y + 33}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--color-muted)"
                >
                  recorded {arrival.time} · {arrival.destination}
                  {isTarget ? ' · target' : ''}
                </text>
              </g>
            )
          })}
          </svg>
        </div>
        )}

        <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 pt-1 text-[10px] text-muted">
          <span>
            Possible reconstruction · the corridor was not filmed. Dock times are
            shown recorded and corrected.
          </span>
          <span className="flex items-center gap-3">
            <LegendKey className="bg-ink" shape="circle" label="Observed" />
            <LegendKey className="bg-accent" shape="line" label="Feasible route" />
            <LegendKey
              className="bg-rejected"
              shape="line"
              label="Rejected by a bound"
            />
            {reduce ? null : (
              <span className="text-muted/80">Drag the offset to preview</span>
            )}
          </span>
        </figcaption>
      </figure>
    </Panel>
  )
}

function ScenarioRoutes({
  scenario,
  domain,
  displayOffset,
  selected,
  replay,
  replayKey,
  onSelect,
}: {
  scenario: Scenario
  domain: { start: number; end: number }
  displayOffset: number
  selected: boolean
  replay: boolean
  replayKey: number
  onSelect: () => void
}) {
  const reviewed = useInvestigation((state) => state.reviewed)
  const reduce = useReducedMotion()
  const feasible = isFeasible(scenario)

  // Redundant pointer shortcut: the scenario table is the keyboard path.
  return (
    <motion.g
      onClick={onSelect}
      className="cursor-pointer"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      {scenario.legs.map((leg, index) => {
        const departure = departureById(reviewed, leg.departureId)
        const arrival = arrivalById(reviewed, leg.arrivalId)
        if (!departure || !arrival) return null
        const departureTime = trySeconds(departure.time)
        const arrivalTime = trySeconds(arrival.time)
        if (departureTime === null || arrivalTime === null) return null
        const x1 = xAt(departureTime, domain, WIDTH)
        const x2 = xAt(arrivalTime - displayOffset, domain, WIDTH)
        const d = routePath(x1, DESK_Y + 6, x2, DOCK_Y - 6)
        // Stagger labels along the curve so crossing routes stay readable.
        const label = routePointAt(
          index === 0 ? 0.3 : 0.68,
          x1,
          DESK_Y + 6,
          x2,
          DOCK_Y - 6,
        )
        return (
          <g key={`${leg.departureId}-${leg.arrivalId}`}>
            <path
              d={d}
              fill="none"
              stroke={feasible ? 'var(--color-accent)' : 'var(--color-rejected)'}
              strokeWidth={selected ? 3 : feasible ? 1.6 : 1.2}
              strokeOpacity={feasible ? (selected ? 0.95 : 0.5) : 0.45}
              strokeDasharray={feasible && selected ? undefined : '5 4'}
            />
            {replay && replayKey > 0 ? (
              <RouteStroke
                key={`replay-${replayKey}`}
                d={d}
                rejected={!feasible}
                reduced={reduce ?? false}
              />
            ) : null}
            {selected ? (
              <g>
                {/* A small chip keeps the duration readable where routes cross. */}
                <rect
                  x={label.x - 14}
                  y={label.y - 7.5}
                  width={28}
                  height={15}
                  rx={3}
                  fill="var(--color-canvas)"
                  fillOpacity={0.92}
                  stroke="var(--color-line)"
                  strokeOpacity={0.5}
                />
                <text
                  x={label.x}
                  y={label.y + 3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fill={feasible ? 'var(--color-focus)' : 'var(--color-rejected)'}
                  fontFamily="var(--font-mono)"
                >
                  {leg.seconds} s
                </text>
              </g>
            ) : null}
          </g>
        )
      })}
    </motion.g>
  )
}

/**
 * Temporary replay overlay (FRONTEND.md §8). The permanent line stays static, so
 * the final frame is correct with animations disabled.
 */
function RouteStroke({
  d,
  rejected,
  reduced,
}: {
  d: string
  rejected: boolean
  reduced: boolean
}) {
  return (
    <motion.path
      d={d}
      fill="none"
      stroke={rejected ? 'var(--color-rejected)' : 'var(--color-focus)'}
      strokeWidth={3.5}
      strokeLinecap="round"
      pointerEvents="none"
      initial={reduced ? false : { pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: reduced ? 0 : 0.6, ease: 'easeOut' }}
      aria-hidden
    />
  )
}

function LegendKey({
  className,
  shape,
  label,
}: {
  className: string
  shape: 'circle' | 'line'
  label: string
}) {
  return (
    <span className="flex items-center gap-1">
      <span
        aria-hidden
        className={
          shape === 'circle'
            ? `size-2 rounded-full ${className}`
            : `h-0.5 w-4 ${className}`
        }
      />
      {label}
    </span>
  )
}
