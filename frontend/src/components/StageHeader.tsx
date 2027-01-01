import type { ReactNode } from "react"

interface StageHeaderProps {
  step: string
  eyebrow: string
  title: string
  description: string
  children?: ReactNode
}

export function StageHeader({ step, eyebrow, title, description, children }: StageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl space-y-2">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">
          <span className="rounded-md border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-normal text-indigo-600">
            {step}
          </span>
          <span>{eyebrow}</span>
        </div>
        <h1 className="font-display text-[1.7rem] font-semibold leading-tight tracking-[-0.03em] text-slate-900 sm:text-[2rem]">
          {title}
        </h1>
        <p className="text-sm leading-relaxed text-slate-500">{description}</p>
      </div>
      {children}
    </div>
  )
}
