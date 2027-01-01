import { FIXTURE_NAMES, FIXTURES, type FixtureName } from "@/api/fixtures"
import { STATUS_META, type Tone } from "@/lib/decision"
import { cn } from "@/lib/utils"

const LABELS: Record<FixtureName, string> = {
  ambiguous: "Ambiguous",
  witness: "Witness",
  five: "Five",
  blurred: "Blurred",
  exact: "Exact",
  inconsistent: "Inconsistent",
  venue2: "Venue 2",
}

const TONE_DOT: Record<Tone, string> = {
  muted: "bg-muted",
  uncertain: "bg-uncertain",
  verified: "bg-verified",
  rejected: "bg-rejected",
  conflict: "bg-conflict",
}

interface SampleSwitcherProps {
  venue: FixtureName
  onSelect: (name: FixtureName) => void
}

export function SampleSwitcher({ venue, onSelect }: SampleSwitcherProps) {
  return (
    <nav aria-label="Sample fixtures" className="flex flex-wrap items-center gap-1.5">
      {FIXTURE_NAMES.map((name) => {
        const active = name === venue
        const tone = STATUS_META[FIXTURES[name].response.status].tone
        return (
          <button
            key={name}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(name)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
              active
                ? "border-accent bg-accent/15 text-ink"
                : "border-line bg-transparent text-muted hover:bg-white/5 hover:text-ink",
            )}
          >
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", TONE_DOT[tone])} />
            {LABELS[name]}
          </button>
        )
      })}
    </nav>
  )
}
