import type { Arrival, Departure } from '@/api/contracts'
import type { CaseData } from './model'
import { glMarkup } from './stickers'

export type IconName = 'ok' | 'no' | 'half' | 'w' | 'ret' | 'mn'

const IC: Record<IconName, string> = {
  ok: '<path d="m2.500 8.500 3.500 3.500 7.500-8"/>',
  no: '<path d="m3.500 3.500 9 9m0-9-9 9"/>',
  half: '<circle cx="8" cy="8" r="6.300"/><path d="M8 1.700a6.300 6.300 0 0 1 0 12.600z" fill="currentColor"/>',
  w: '<path d="M8 2 1.500 13.500h13zM8 6.500v3.400M8 11.700v.1"/>',
  ret: '<path d="M5.500 2.500 2 6l3.500 3.500M2.500 6H10a3.800 3.800 0 0 1 0 7.600H7"/>',
  mn: '<path d="M3.500 8h9"/>',
}

export function Icon({ name, size = 15 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.900"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: IC[name] }}
    />
  )
}

export function Sticker({
  marking,
  item,
  size = 22,
}: {
  marking: string
  item?: string
  size?: number
}) {
  const index = item === 'projector' ? 0 : 1
  const shape = marking.trim()
  if (!shape) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="-13 -13 26 26"
        role="img"
        aria-label="Sticker marking not confirmed"
      >
        <circle
          r="13"
          fill="var(--band)"
          stroke="var(--ctl)"
          strokeDasharray="3 2"
        />
        <text
          x="0"
          y="5"
          textAnchor="middle"
          style={{ font: '600 13px var(--ui)', fill: 'var(--mut)' }}
        >
          ?
        </text>
      </svg>
    )
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="-13 -13 26 26"
      role="img"
      aria-label={`${shape} sticker`}
      dangerouslySetInnerHTML={{
        __html: `<circle r="13" fill="var(--i${index})"/>${glMarkup(
          shape,
          'var(--bg)',
        )}`,
      }}
    />
  )
}

export function Picture({
  record,
  images,
  base,
}: {
  record: Departure | Arrival
  images: Record<string, string>
  base: CaseData
}) {
  const image = images[record.id]
  if (image) {
    return (
      <img src={image} alt={`Camera still ${record.id}`} draggable={false} />
    )
  }
  if ('destination' in record) {
    return (
      <span className="m" style={{ fontSize: 14 }}>
        Plain back
      </span>
    )
  }
  const departure = record
  const matching = base.departures.find((item) => item.id === departure.id)
  const item = matching?.item || departure.item
  if (departure.marking.trim() || item) {
    return (
      <Sticker
        marking={departure.marking}
        item={item}
        size={48}
      />
    )
  }
  return (
    <span className="m" style={{ fontSize: 14 }}>
      No still
    </span>
  )
}
