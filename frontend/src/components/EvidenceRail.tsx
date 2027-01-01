import { useMemo } from 'react'
import {
  Camera,
  Clock3,
  Gauge,
  MessageSquareQuote,
  Sparkles,
  Truck,
} from 'lucide-react'
import type {
  Arrival,
  Calibration,
  Clock,
  Departure,
  Travel,
  Witness,
} from '@/api/contracts'
import { corrected, formatOffset, formatOffsetRange } from '@/lib/time'
import { useInvestigation } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Panel } from './ui/Panel'

type EvidenceRecord =
  | { kind: 'departure'; id: string; departure: Departure }
  | { kind: 'arrival'; id: string; arrival: Arrival }
  | { kind: 'travel'; id: string; travel: Travel }
  | { kind: 'clock'; id: string; clock: Clock }
  | { kind: 'calibration'; id: string; calibration: Calibration }
  | { kind: 'witness'; id: string; witness: Witness }

const KIND_ICON: Record<EvidenceRecord['kind'], typeof Camera> = {
  departure: Camera,
  arrival: Truck,
  travel: Gauge,
  clock: Clock3,
  calibration: Sparkles,
  witness: MessageSquareQuote,
}

/**
 * Evidence ledger. Each row keeps the recorded camera time and, for the dock,
 * the corrected time at the inspected offset (FRONTEND.md §7). In live mode
 * the uploaded still and extracted-vs-reviewed values sit beside the record;
 * sample fixtures stay text-only because they carry no camera images.
 */
export function EvidenceRail() {
  const reviewed = useInvestigation((state) => state.reviewed)
  const inspectedOffset = useInvestigation((state) => state.inspectedOffset)
  const selectedId = useInvestigation((state) => state.selectedEvidenceId)
  const selectEvidence = useInvestigation((state) => state.selectEvidence)

  const records = useMemo<EvidenceRecord[]>(() => {
    const list: EvidenceRecord[] = [
      ...reviewed.departures.map(
        (departure) =>
          ({ kind: 'departure', id: departure.id, departure }) as const,
      ),
      ...reviewed.arrivals.map(
        (arrival) => ({ kind: 'arrival', id: arrival.id, arrival }) as const,
      ),
      { kind: 'travel', id: reviewed.travel.id, travel: reviewed.travel },
      { kind: 'clock', id: reviewed.clock.id, clock: reviewed.clock },
    ]
    if (reviewed.calibration) {
      list.push({
        kind: 'calibration',
        id: reviewed.calibration.id,
        calibration: reviewed.calibration,
      })
    }
    if (reviewed.witness) {
      list.push({
        kind: 'witness',
        id: reviewed.witness.id,
        witness: reviewed.witness,
      })
    }
    return list
  }, [reviewed])

  const selected = records.find((record) => record.id === selectedId) ?? null
  const desk = records.filter((record) => record.kind === 'departure')
  const dock = records.filter((record) => record.kind === 'arrival')
  const clockRecords = records.filter(
    (record) =>
      record.kind === 'clock' ||
      record.kind === 'calibration' ||
      record.kind === 'travel',
  )
  const testimony = records.filter((record) => record.kind === 'witness')

  return (
    <Panel
      id="evidence-rail"
      title="Evidence ledger"
      hint="Select a record to inspect its source fields and mapping."
      bodyClassName="p-2"
      className="min-h-0"
    >
      <Section
        title="Desk camera"
        records={desk}
        selectedId={selectedId}
        onSelect={selectEvidence}
        inspectedOffset={inspectedOffset}
      />
      <Section
        title="Loading camera"
        records={dock}
        selectedId={selectedId}
        onSelect={selectEvidence}
        inspectedOffset={inspectedOffset}
      />
      <Section
        title="Clock and bounds"
        records={clockRecords}
        selectedId={selectedId}
        onSelect={selectEvidence}
        inspectedOffset={inspectedOffset}
      />
      {testimony.length > 0 ? (
        <Section
          title="Testimony"
          records={testimony}
          selectedId={selectedId}
          onSelect={selectEvidence}
          inspectedOffset={inspectedOffset}
        />
      ) : (
        <p className="px-2 py-1.5 text-[10px] text-muted">
          No testimony recorded. Removing or adding it never changes
          feasibility.
        </p>
      )}

      {selected ? (
        <EvidenceDetail record={selected} inspectedOffset={inspectedOffset} />
      ) : (
        <p className="mt-1 rounded-lg border border-dashed border-line/60 px-2.5 py-2 text-[10px] text-muted">
          No record selected. Text records are shown; upload stills in live mode
          to keep source frames beside the reviewed fields.
        </p>
      )}
    </Panel>
  )
}

function Section({
  title,
  records,
  selectedId,
  onSelect,
  inspectedOffset,
}: {
  title: string
  records: EvidenceRecord[]
  selectedId: string | null
  onSelect: (id: string) => void
  inspectedOffset: number
}) {
  if (records.length === 0) return null
  return (
    <div className="mb-1.5">
      <h3 className="px-2 pb-1 text-[10px] uppercase tracking-[0.12em] text-muted">
        {title}
      </h3>
      <ul className="space-y-1">
        {records.map((record) => (
          <li key={record.id}>
            <button
              type="button"
              aria-pressed={record.id === selectedId}
              onClick={() => onSelect(record.id)}
              className={`w-full rounded-lg border px-2 py-1.5 text-left transition-colors ${
                record.id === selectedId
                  ? 'border-accent/70 bg-accent/10'
                  : 'border-transparent hover:border-line/70 hover:bg-line/10'
              }`}
            >
              <Summary record={record} inspectedOffset={inspectedOffset} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Summary({
  record,
  inspectedOffset,
}: {
  record: EvidenceRecord
  inspectedOffset: number
}) {
  const Icon = KIND_ICON[record.kind]
  const source = useInvestigation((state) => state.liveSources[record.id])
  return (
    <div className="flex items-start gap-2">
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="tnum font-mono text-[11px] text-ink">{record.id}</span>
          <span className="tnum font-mono text-[10px] text-muted">
            {headline(record)}
          </span>
        </div>
        <p className="truncate text-[10px] text-muted">
          {subline(record, inspectedOffset)}
        </p>
        {source ? (
          <img
            src={source.url}
            alt={`${record.id} source still`}
            loading="lazy"
            className="mt-1 h-12 w-full rounded-md border border-line/60 object-cover"
          />
        ) : null}
      </div>
    </div>
  )
}

function headline(record: EvidenceRecord): string {
  switch (record.kind) {
    case 'departure':
      return record.departure.time
    case 'arrival':
      return record.arrival.time
    case 'travel':
      return `${record.travel.min}–${record.travel.max} s`
    case 'clock':
      return formatOffsetRange(record.clock.offsets)
    case 'calibration':
      return formatOffsetRange(record.calibration.offsets)
    case 'witness':
      return 'statement'
  }
}

function subline(record: EvidenceRecord, inspectedOffset: number): string {
  switch (record.kind) {
    case 'departure':
      return `${record.departure.marking || 'marking unknown'} → ${record.departure.item}`
    case 'arrival':
      return `Back visible · marking unknown · ${record.arrival.destination} at ${corrected(record.arrival.time, inspectedOffset)} (${formatOffset(inspectedOffset)})`
    case 'travel':
      return 'inclusive walking-time window'
    case 'clock':
      return 'allowed offsets, B ahead of A'
    case 'calibration':
      return 'clock evidence'
    case 'witness': {
      const { marking, destination } = record.witness
      return marking && destination
        ? `${marking} → ${destination}`
        : 'unresolved reference'
    }
  }
}

function EvidenceDetail({
  record,
  inspectedOffset,
}: {
  record: EvidenceRecord
  inspectedOffset: number
}) {
  const source = useInvestigation((state) => state.liveSources[record.id])
  return (
    <div className="mt-1 rounded-lg border border-line/70 bg-canvas/50 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="tnum font-mono text-[11px] text-ink">{record.id}</span>
        <Badge tone="neutral">{record.kind}</Badge>
      </div>
      {source ? (
        <figure className="mt-2 overflow-hidden rounded-lg border border-line/60 bg-panel">
          <img
            src={source.url}
            alt={`${record.id} source still`}
            className="max-h-40 w-full object-cover"
          />
          <figcaption className="truncate px-2 py-1 text-[9px] text-muted">
            Source: {source.filename} ({source.role})
          </figcaption>
        </figure>
      ) : null}
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[10px]">
        <Rows record={record} inspectedOffset={inspectedOffset} />
      </dl>
      <p className="mt-1.5 text-[10px] leading-snug text-muted">
        {note(record)}
      </p>
    </div>
  )
}

function Rows({
  record,
  inspectedOffset,
}: {
  record: EvidenceRecord
  inspectedOffset: number
}) {
  const extraction = useInvestigation((state) => state.extraction)
  const original = extraction?.observations.find(
    (observation) => observation.id === record.id,
  )
  const pairs: [string, string][] = []
  switch (record.kind) {
    case 'departure':
      pairs.push(['role', 'desk camera'])
      if (original) {
        pairs.push(
          ['extracted time', original.time ?? 'unreadable'],
          ['reviewed time', record.departure.time],
          ['extracted marking', original.marking ?? 'unreadable'],
          ['reviewed marking', record.departure.marking || 'unreadable'],
        )
      } else {
        pairs.push(
          ['recorded time', record.departure.time],
          ['marking', record.departure.marking || 'unreadable'],
        )
      }
      pairs.push(['inventory item', record.departure.item])
      break
    case 'arrival':
      pairs.push(['role', 'loading camera'])
      if (original) {
        pairs.push(
          ['extracted time', original.time ?? 'unreadable'],
          ['reviewed time', record.arrival.time],
          ['extracted destination', original.destination ?? 'unreadable'],
          ['reviewed destination', record.arrival.destination],
        )
      } else {
        pairs.push(
          ['recorded time', record.arrival.time],
          ['destination', record.arrival.destination],
        )
      }
      pairs.push(
        ['corrected time', `${corrected(record.arrival.time, inspectedOffset)} at ${formatOffset(inspectedOffset)}`],
        ['marking', 'unknown (plain back)'],
      )
      break
    case 'travel':
      pairs.push(
        ['minimum', `${record.travel.min} s`],
        ['maximum', `${record.travel.max} s`],
        ['bounds', 'inclusive'],
      )
      break
    case 'clock':
      pairs.push(
        ['offsets', record.clock.offsets.map(formatOffset).join(', ')],
        ['sign', 'positive means B runs ahead of A'],
      )
      break
    case 'calibration':
      pairs.push(['offsets', record.calibration.offsets.map(formatOffset).join(', ')])
      if (record.calibration.timeA && record.calibration.timeB) {
        pairs.push(
          ['flash A', record.calibration.timeA],
          ['flash B', record.calibration.timeB],
        )
      } else {
        pairs.push(['kind', 'blurred range · no exact value inferred'])
      }
      break
    case 'witness':
      pairs.push(
        ['statement', record.witness.text],
        ['marking', record.witness.marking ?? 'unresolved'],
        ['destination', record.witness.destination ?? 'unresolved'],
        ['weight', 'annotation only'],
      )
      break
  }
  return (
    <>
      {pairs.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="uppercase tracking-[0.08em] text-muted">{label}</dt>
          <dd className="tnum break-words font-mono text-ink">{value}</dd>
        </div>
      ))}
    </>
  )
}

function note(record: EvidenceRecord): string {
  switch (record.kind) {
    case 'departure':
      return 'The sticker is an inventory mapping. A destination never establishes identity.'
    case 'arrival':
      return 'A plain back is expected to be unreadable. It is left null, never guessed.'
    case 'travel':
      return 'Boundaries count: a leg of exactly the minimum or maximum is legal.'
    case 'clock':
      return 'The clock range is an assumption about the two cameras, not an observation.'
    case 'calibration':
      return 'Intersected with the base clock; the base range is preserved separately.'
    case 'witness':
      return 'Soft evidence: it can support a route, and can never make one feasible.'
  }
}
