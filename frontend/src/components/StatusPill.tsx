import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  XCircle,
} from 'lucide-react'
import type { DisplayStatus } from '@/api/contracts'
import { STATUS_LABEL, STATUS_TONE, type Tone } from '@/lib/decision'
import { cn } from '@/lib/cn'

const STATUS_ICON = {
  VERIFIED: CheckCircle2,
  INCONCLUSIVE: HelpCircle,
  MISROUTED: XCircle,
  INCONSISTENT: AlertTriangle,
  INCOMPLETE: Clock,
} as const satisfies Record<DisplayStatus, typeof CheckCircle2>

const PILL_CLASSES: Record<Tone, string> = {
  neutral: 'border-line bg-line/20 text-muted',
  verified: 'border-verified/60 bg-verified/10 text-verified',
  uncertain: 'border-uncertain/60 bg-uncertain/10 text-uncertain',
  rejected: 'border-rejected/60 bg-rejected/10 text-rejected',
  conflict: 'border-conflict/60 bg-conflict/10 text-conflict',
  muted: 'border-line bg-line/20 text-muted',
  accent: 'border-accent/60 bg-accent/10 text-focus',
}

/** Colour plus icon plus word: a state is never carried by colour alone. */
export function StatusPill({
  status,
  className,
}: {
  status: DisplayStatus
  className?: string
}) {
  const Icon = STATUS_ICON[status]
  const tone = STATUS_TONE[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em]',
        PILL_CLASSES[tone],
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {STATUS_LABEL[status]}
    </span>
  )
}
