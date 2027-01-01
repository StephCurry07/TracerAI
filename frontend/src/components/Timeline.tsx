import { motion, useReducedMotion } from "motion/react"

import type { SolveRequest, SolveResult } from "@/api/contracts"
import { EASE_OUT } from "@/lib/motion"
import { formatSeconds, seconds } from "@/lib/timeline"
import { cn } from "@/lib/utils"

const VIEW_W = 760
const VIEW_H = 236
const PAD_L = 76
const PAD_R = 40
const DESK_Y = 86
const DOCK_Y = 168

interface TimelineProps {
  snapshot: SolveRequest
  result: SolveResult
  inspectedOffset: number | null
  onInspectOffset: (offset: number) => void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export function Timeline({ snapshot, result, inspectedOffset, onInspectOffset }: TimelineProps) {
  const reduceMotion = useReducedMotion()
  const activeOffset = inspectedOffset ?? snapshot.clock.offsets[0] ?? 0
  const deskTimes = snapshot.departures.map((departure) => seconds(departure.time))
  const domainTimes = [
    ...deskTimes,
    ...snapshot.clock.offsets.flatMap((offset) =>
      snapshot.arrivals.map((arrival) => seconds(arrival.time) - offset),
    ),
  ]
  const start = Math.min(...domainTimes) - 1
  const end = Math.max(...domainTimes) + 1
  const span = Math.max(1, end - start)
  const xAt = (time: number) => PAD_L + ((VIEW_W - PAD_L - PAD_R) * (time - start)) / span

  const departures = snapshot.departures.map((departure) => ({
    ...departure,
    x: xAt(seconds(departure.time)),
  }))
  const arrivals = snapshot.arrivals.map((arrival) => {
    const recorded = seconds(arrival.time)
    const corrected = recorded - activeOffset
    return { ...arrival, recorded, corrected, x: xAt(corrected) }
  })
  const departureById = new Map(departures.map((departure) => [departure.id, departure]))
  const arrivalById = new Map(arrivals.map((arrival) => [arrival.id, arrival]))
  const offsetScenarios = result.scenarios.filter((scenario) => scenario.offset === activeOffset)
  const feasibleAtOffset = offsetScenarios.filter((scenario) => scenario.violations.length === 0).length
  const ticks = Array.from({ length: span + 1 }, (_, index) => start + index)
  const midY = (DESK_Y + DOCK_Y) / 2

  return (
    <section className="panel-card overflow-hidden" aria-label="Reconstruction timeline">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-2 pt-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-slate-900">
              Reconstruction timeline
            </h2>
            <span className="rounded-full border border-indigo-200/80 bg-indigo-50 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-indigo-600 shadow-sm shadow-indigo-500/10">
              Possible reconstruction
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Recorded dock times corrected by the inspected offset · preview only
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
          <span className="px-2 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Inspect</span>
          {snapshot.clock.offsets.map((value) => {
            const active = value === activeOffset
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => onInspectOffset(value)}
                className={cn(
                  "relative rounded-lg px-2.5 py-1 font-mono text-xs tabular-nums transition-colors",
                  active ? "font-semibold text-indigo-700" : "text-slate-500 hover:text-slate-900",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="timeline-offset-pill"
                    className="absolute inset-0 rounded-lg border border-indigo-200 bg-white shadow-sm shadow-indigo-500/10"
                    transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 34 }}
                  />
                ) : null}
                <span className="relative">+{value} s</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="px-2 pt-1">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-auto w-full"
          role="img"
          aria-label={`Timeline preview at +${activeOffset} seconds offset`}
        >
          <defs>
            <linearGradient id="route-feasible" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
            <filter id="route-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {ticks.map((tick) => (
            <line
              key={tick}
              x1={xAt(tick)}
              x2={xAt(tick)}
              y1={28}
              y2={VIEW_H - 28}
              stroke="rgba(15,23,42,0.055)"
              strokeWidth="1"
            />
          ))}

          <line x1={PAD_L} x2={VIEW_W - PAD_R} y1={DESK_Y} y2={DESK_Y} stroke="rgba(15,23,42,0.10)" strokeWidth="1" />
          <line x1={PAD_L} x2={VIEW_W - PAD_R} y1={DOCK_Y} y2={DOCK_Y} stroke="rgba(15,23,42,0.10)" strokeWidth="1" />

          <text x="14" y={DESK_Y + 4} fill="#0F172A" fontSize="11" fontWeight="700">
            Desk
          </text>
          <text x="14" y={DESK_Y + 18} fill="#94A3B8" fontSize="9" fontWeight="500">
            Camera A · reference
          </text>
          <text x="14" y={DOCK_Y + 4} fill="#0F172A" fontSize="11" fontWeight="700">
            Dock
          </text>
          <text x="14" y={DOCK_Y + 18} fill="#94A3B8" fontSize="9" fontWeight="500">
            Camera B · corrected
          </text>

          {offsetScenarios.map((scenario, scenarioIndex) => {
            const rejected = scenario.violations.length > 0
            return scenario.legs.map((leg, legIndex) => {
              const departure = departureById.get(leg.departureId)
              const arrival = arrivalById.get(leg.arrivalId)
              if (!departure || !arrival) return null
              const path = `M ${departure.x} ${DESK_Y} C ${departure.x} ${midY}, ${arrival.x} ${midY}, ${arrival.x} ${DOCK_Y}`
              return (
                <motion.path
                  key={`${activeOffset}-${scenarioIndex}-${legIndex}`}
                  d={path}
                  fill="none"
                  stroke={rejected ? "#E11D48" : "url(#route-feasible)"}
                  strokeWidth={rejected ? 1.5 : 2.6}
                  strokeLinecap="round"
                  strokeDasharray={rejected ? "5 6" : undefined}
                  filter={rejected ? undefined : "url(#route-glow)"}
                  initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: rejected ? 0.45 : 0.95 }}
                  transition={{
                    duration: reduceMotion ? 0 : 0.65,
                    delay: reduceMotion ? 0 : 0.06 + scenarioIndex * 0.08 + legIndex * 0.06,
                    ease: EASE_OUT,
                  }}
                />
              )
            })
          })}

          {departures.map((departure) => (
            <g key={departure.id}>
              <motion.circle
                cx={departure.x}
                cy={DESK_Y}
                r={5}
                fill="#0F172A"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                initial={reduceMotion ? false : { scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 480, damping: 26 }}
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
              />
              <text x={departure.x} y={DESK_Y - 38} textAnchor="middle" fill="#0F172A" fontSize="10" fontWeight="700">
                {departure.id}
              </text>
              <text x={departure.x} y={DESK_Y - 25} textAnchor="middle" fill="#64748B" fontSize="9" fontWeight="500">
                {departure.marking} → {departure.item}
              </text>
              <text
                x={departure.x}
                y={DESK_Y - 12}
                textAnchor="middle"
                fill="#334155"
                fontSize="9.5"
                fontFamily="'JetBrains Mono Variable', monospace"
              >
                {departure.time}
              </text>
            </g>
          ))}

          {arrivals.map((arrival) => {
            const labelX = clamp(arrival.x, 62, VIEW_W - 62)
            return (
              <g key={arrival.id}>
                <circle cx={arrival.x} cy={DOCK_Y} r={12} fill="rgba(79,70,229,0.10)" />
                <motion.circle
                  cx={arrival.x}
                  cy={DOCK_Y}
                  r={5}
                  fill="#4F46E5"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  initial={reduceMotion ? false : { scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 480, damping: 26, delay: reduceMotion ? 0 : 0.05 }}
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                />
                <text x={labelX} y={DOCK_Y + 26} textAnchor="middle" fill="#0F172A" fontSize="10" fontWeight="700">
                  {arrival.id} · {arrival.destination}
                </text>
                <text
                  x={labelX}
                  y={DOCK_Y + 39}
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize="9"
                  fontFamily="'JetBrains Mono Variable', monospace"
                >
                  B {arrival.time}
                </text>
                <text
                  x={labelX}
                  y={DOCK_Y + 51}
                  textAnchor="middle"
                  fill="#4F46E5"
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="'JetBrains Mono Variable', monospace"
                >
                  A {formatSeconds(arrival.corrected)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.06] px-5 py-3 text-[11px] text-slate-500">
        <span>
          Inspecting <span className="font-mono font-semibold text-slate-900 tabular-nums">+{activeOffset} s</span> ·{" "}
          {feasibleAtOffset} feasible of {offsetScenarios.length} scenarios at this offset
        </span>
        <span>Preview only — the global verdict stays tied to the full snapshot.</span>
      </div>
    </section>
  )
}
