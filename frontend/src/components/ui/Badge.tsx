import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { Tone } from '@/lib/decision'

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'border-line/70 bg-line/20 text-muted',
  accent: 'border-accent/50 bg-accent/10 text-focus',
  verified: 'border-verified/50 bg-verified/10 text-verified',
  uncertain: 'border-uncertain/50 bg-uncertain/10 text-uncertain',
  rejected: 'border-rejected/50 bg-rejected/10 text-rejected',
  conflict: 'border-conflict/50 bg-conflict/10 text-conflict',
  muted: 'border-line/60 bg-transparent text-muted',
}

export function Badge({
  tone = 'neutral',
  icon,
  title,
  children,
  className,
}: {
  tone?: Tone
  icon?: ReactNode
  title?: string
  children: ReactNode
  className?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}
