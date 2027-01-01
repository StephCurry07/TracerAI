import { cn } from "@/lib/utils"

export function MarkingGlyph({ marking, className }: { marking: string; className?: string }) {
  const value = marking.toLowerCase()

  if (value.includes("circle")) {
    return (
      <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden="true">
        <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
    )
  }
  if (value.includes("stripes")) {
    return (
      <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden="true">
        <path d="M5 9h14M5 12h14M5 15h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    )
  }
  if (value.includes("star")) {
    return (
      <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden="true">
        <path
          d="M12 4l2.2 5.2 5.6.5-4.3 3.7 1.3 5.5L12 16l-4.8 2.9 1.3-5.5-4.3-3.7 5.6-.5z"
          fill="currentColor"
        />
      </svg>
    )
  }
  if (value.includes("triangle")) {
    return (
      <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden="true">
        <path d="M12 5l7.5 13h-15z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      </svg>
    )
  }
  return <span className={cn("block size-2.5 rounded-full bg-current", className)} aria-hidden="true" />
}
