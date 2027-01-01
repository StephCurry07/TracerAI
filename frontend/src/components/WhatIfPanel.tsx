import { useState } from 'react'
import { Eraser, Info, SlidersHorizontal, Sparkles } from 'lucide-react'
import type { Calibration, Travel } from '@/api/contracts'
import { flashTimesFromExtraction } from '@/lib/liveDraft'
import {
  formatOffset,
  formatOffsetRange,
  isClockTime,
  seconds,
} from '@/lib/time'
import { useInvestigation } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { Panel } from './ui/Panel'

/**
 * What-if controls and evidence removal (FRONTEND.md §6).
 *
 * Rule kept visible here: a changed bound is a labelled assumption, an
 * inspection is not. In sample replay there is no solver to recompute with, so
 * every edit is disabled rather than faked.
 */
export function WhatIfPanel() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const baseline = useInvestigation((state) => state.baseline)
  const mode = useInvestigation((state) => state.mode)
  const edits = useInvestigation((state) => state.edits)
  const extraction = useInvestigation((state) => state.extraction)
  const setTravelSimulation = useInvestigation((state) => state.setTravelSimulation)
  const discardSimulation = useInvestigation((state) => state.discardSimulation)
  const setWitnessIncluded = useInvestigation((state) => state.setWitnessIncluded)
  const setCalibrationIncluded = useInvestigation(
    (state) => state.setCalibrationIncluded,
  )
  const applyCalibration = useInvestigation((state) => state.applyCalibration)

  const readOnly = mode === 'sample'
  const hasBaselineCalibration = baseline.calibration !== null
  const presetActive = edits.calibrationOverride !== null
  const blurredPreset = [6, 7].filter((offset) =>
    baseline.clock.offsets.includes(offset),
  )
  const extractedFlash = flashTimesFromExtraction(extraction)
  const exactInitialA = baseline.calibration?.timeA ?? extractedFlash.timeA
  const exactInitialB = baseline.calibration?.timeB ?? extractedFlash.timeB

  return (
    <Panel
      title="What-if and evidence removal"
      hint="Edits recompute from the original evidence; nothing here rewrites an observation."
      actions={
        edits.travel ? <Badge tone="uncertain">Simulation active</Badge> : null
      }
      className="min-h-0"
    >
      {readOnly ? (
        <p className="mb-2.5 flex items-start gap-1.5 rounded-lg border border-uncertain/40 bg-uncertain/5 px-2 py-1.5 text-[10px] leading-snug text-uncertain">
          <Info aria-hidden className="mt-0.5 size-3 shrink-0" />
          Sample replay holds a recorded request and response. Evidence edits are
          disabled so the screen can never show a verdict that no solver
          produced. Live mode enables them once the API is running.
        </p>
      ) : null}

      <div className="space-y-3">
        <TravelBoundsEditor
          key={`${reviewed.travel.min}:${reviewed.travel.max}`}
          travel={reviewed.travel}
          readOnly={readOnly}
          active={edits.travel !== null}
          onApply={setTravelSimulation}
          onDiscard={discardSimulation}
        />

        <div className="border-t border-line/50 pt-2.5">
          <p className="text-[11px] font-medium text-ink">Testimony</p>
          <p className="mt-0.5 text-[10px] text-muted">
            Annotation only. Removing it changes no feasible route.
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={reviewed.witness !== null}
              disabled={readOnly || baseline.witness === null}
              onClick={() => setWitnessIncluded(reviewed.witness === null)}
              className={`h-6 w-11 rounded-full border transition-colors disabled:opacity-40 ${
                reviewed.witness === null
                  ? 'border-line bg-canvas'
                  : 'border-accent/70 bg-accent/40'
              }`}
            >
              <span
                className={`block size-4 rounded-full bg-ink transition-transform ${
                  reviewed.witness === null ? 'translate-x-1' : 'translate-x-6'
                }`}
              />
            </button>
            <span className="text-[10px] text-muted">
              {baseline.witness === null
                ? 'No testimony in this snapshot'
                : reviewed.witness
                  ? 'Included'
                  : 'Removed'}
            </span>
          </div>
        </div>

        <div className="border-t border-line/50 pt-2.5">
          <p className="text-[11px] font-medium text-ink">Clock calibration</p>
          <p className="mt-0.5 text-[10px] text-muted">
            Removing it restores the base range {formatOffsetRange(baseline.clock.offsets)}{' '}
            — rejected routes can come back.
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone={reviewed.calibration ? 'accent' : 'muted'}>
              {reviewed.calibration
                ? formatOffsetRange(reviewed.calibration.offsets)
                : 'no calibration'}
            </Badge>
            {presetActive ? <Badge tone="uncertain">Preset applied</Badge> : null}
            <Button
              size="sm"
              variant="outline"
              disabled={readOnly || reviewed.calibration === null}
              onClick={() => setCalibrationIncluded(false)}
            >
              Remove
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={
                readOnly ||
                !hasBaselineCalibration ||
                (reviewed.calibration !== null && !presetActive)
              }
              onClick={() => setCalibrationIncluded(true)}
            >
              Restore baseline
            </Button>
          </div>
          <p className="mt-1 text-[10px] text-muted">
            A precise flash is applied only from the flash frame pair; the
            interface never infers a value from a blurred frame.
          </p>

          <div className="mt-2 rounded-lg border border-line/60 bg-canvas/40 p-2">
            <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
              <Sparkles aria-hidden className="size-3" />
              Calibration presets (live solve)
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={readOnly || blurredPreset.length === 0}
                title="Apply the reviewed blurred range over the base clock and solve"
                onClick={() =>
                  applyCalibration({
                    id: baseline.calibration?.id ?? 'E08',
                    offsets: blurredPreset,
                  })
                }
              >
                Apply blurred {formatOffsetRange(blurredPreset)}
              </Button>
            </div>
            <ExactFlashEditor
              key={`${exactInitialA}:${exactInitialB}:${baseline.calibration?.id ?? ''}`}
              initialA={exactInitialA}
              initialB={exactInitialB}
              calibrationId={baseline.calibration?.id ?? 'E08'}
              baseOffsets={baseline.clock.offsets}
              readOnly={readOnly}
              onApply={applyCalibration}
            />
            <p className="mt-1 text-[10px] leading-snug text-muted">
              Previewing an offset in the timeline never changes the verdict.
              Applying a preset replaces the active calibration, preserves the
              base clock and sends a new solve.
            </p>
          </div>
        </div>
      </div>
    </Panel>
  )
}

function ExactFlashEditor({
  initialA,
  initialB,
  calibrationId,
  baseOffsets,
  readOnly,
  onApply,
}: {
  initialA: string
  initialB: string
  calibrationId: string
  baseOffsets: readonly number[]
  readOnly: boolean
  onApply: (calibration: Calibration) => void
}) {
  const [timeA, setTimeA] = useState(initialA)
  const [timeB, setTimeB] = useState(initialB)

  const hasInput = timeA.trim().length > 0 || timeB.trim().length > 0
  const validTimes = isClockTime(timeA) && isClockTime(timeB)
  let diff: number | null = null
  let error: string | null = null
  if (hasInput) {
    if (!validTimes) {
      error = 'Enter both flash times as HH:MM:SS.'
    } else {
      diff = seconds(timeB) - seconds(timeA)
      if (diff < 0) {
        error = 'Flash B must be at or after flash A on the same day.'
      }
    }
  }
  const outsideClock = diff !== null && !baseOffsets.includes(diff)

  return (
    <div className="mt-2 border-t border-line/50 pt-2">
      <p className="text-[10px] text-muted">
        Exact flash from the reviewed flash pair
      </p>
      <div className="mt-1 flex flex-wrap items-end gap-2">
        <label className="text-[10px] text-muted">
          Flash A
          <input
            value={timeA}
            disabled={readOnly}
            onChange={(event) => setTimeA(event.target.value)}
            placeholder="16:03:00"
            className="tnum mt-0.5 block h-8 w-24 rounded-lg border border-line bg-panel px-2 font-mono text-xs text-ink disabled:opacity-50"
          />
        </label>
        <label className="text-[10px] text-muted">
          Flash B
          <input
            value={timeB}
            disabled={readOnly}
            onChange={(event) => setTimeB(event.target.value)}
            placeholder="16:03:07"
            className="tnum mt-0.5 block h-8 w-24 rounded-lg border border-line bg-panel px-2 font-mono text-xs text-ink disabled:opacity-50"
          />
        </label>
        <Button
          size="sm"
          disabled={readOnly || diff === null || error !== null}
          onClick={() => {
            if (diff === null) return
            onApply({
              id: calibrationId,
              offsets: [diff],
              timeA,
              timeB,
            })
          }}
        >
          Apply exact{diff !== null && error === null ? ` ${formatOffset(diff)}` : ''}
        </Button>
      </div>
      {error ? (
        <p className="mt-1 text-[10px] text-rejected">{error}</p>
      ) : null}
      {diff !== null && error === null ? (
        <p className="mt-1 text-[10px] text-muted">
          Derived offset {formatOffset(diff)} from {timeB} − {timeA}.
          {outsideClock
            ? ' This offset is outside the base clock set, so applying it will show INCONSISTENT.'
            : ''}
        </p>
      ) : (
        <p className="mt-1 text-[10px] text-muted">
          Pre-filled only from uploaded flashA/flashB frames; edit only against
          the reviewed flash stills.
        </p>
      )}
    </div>
  )
}

function TravelBoundsEditor({
  travel,
  readOnly,
  active,
  onApply,
  onDiscard,
}: {
  travel: Travel
  readOnly: boolean
  active: boolean
  onApply: (travel: Travel) => void
  onDiscard: () => void
}) {
  const [min, setMin] = useState(String(travel.min))
  const [max, setMax] = useState(String(travel.max))

  const parsedMin = Number(min)
  const parsedMax = Number(max)
  const invalid =
    !Number.isInteger(parsedMin) ||
    !Number.isInteger(parsedMax) ||
    parsedMin < 0 ||
    parsedMin > parsedMax
  const dirty = parsedMin !== travel.min || parsedMax !== travel.max

  return (
    <div>
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink">
        <SlidersHorizontal aria-hidden className="size-3" />
        Travel bound (what-if)
      </p>
      <p className="mt-0.5 text-[10px] text-muted">
        Inclusive seconds. A changed bound is an assumption, labelled as such
        on the verdict.
      </p>
      <div className="mt-1.5 flex items-end gap-2">
        <label className="text-[10px] text-muted">
          min
          <input
            type="number"
            min={0}
            value={min}
            disabled={readOnly}
            onChange={(event) => setMin(event.target.value)}
            className="tnum mt-0.5 block h-8 w-16 rounded-lg border border-line bg-canvas px-2 font-mono text-xs text-ink disabled:opacity-50"
          />
        </label>
        <label className="text-[10px] text-muted">
          max
          <input
            type="number"
            min={0}
            value={max}
            disabled={readOnly}
            onChange={(event) => setMax(event.target.value)}
            className="tnum mt-0.5 block h-8 w-16 rounded-lg border border-line bg-canvas px-2 font-mono text-xs text-ink disabled:opacity-50"
          />
        </label>
        <Button
          size="sm"
          disabled={readOnly || invalid || !dirty}
          onClick={() =>
            onApply({
              id: travel.id,
              min: parsedMin,
              max: parsedMax,
            })
          }
        >
          Apply
        </Button>
      </div>
      {invalid ? (
        <p className="mt-1 text-[10px] text-rejected">
          Bounds must be whole seconds with 0 ≤ min ≤ max.
        </p>
      ) : null}
      {active ? (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1"
          disabled={readOnly}
          onClick={onDiscard}
        >
          <Eraser aria-hidden className="size-3" />
          Discard simulation
        </Button>
      ) : null}
    </div>
  )
}
