import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** A titled panel. Keeps heading level and spacing consistent everywhere. */
export function Panel({
  id,
  title,
  hint,
  actions,
  className,
  bodyClassName,
  children,
}: {
  id?: string
  title: string
  hint?: ReactNode
  actions?: ReactNode
  className?: string
  bodyClassName?: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className={cn(
        'flex min-h-0 flex-col rounded-xl border border-line/60 bg-panel',
        className,
      )}
      aria-label={title}
    >
      <header className="flex items-start justify-between gap-3 border-b border-line/50 px-3.5 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate text-[13px] font-semibold tracking-wide text-ink">
            {title}
          </h2>
          {hint ? (
            <p className="mt-0.5 text-[11px] leading-snug text-muted">{hint}</p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </header>
      <div className={cn('min-h-0 flex-1 overflow-auto p-3.5', bodyClassName)}>
        {children}
      </div>
    </section>
  )
}
