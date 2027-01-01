import { FIXTURE_NAMES, FIXTURES, type FixtureName } from "@/api/fixtures"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select"
import { STATUS_META, TONE_ACCENT } from "@/lib/decision"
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

interface SampleSwitcherProps {
  venue: FixtureName
  onSelect: (name: FixtureName) => void
}

export function SampleSwitcher({ venue, onSelect }: SampleSwitcherProps) {
  const pair = FIXTURES[venue]
  const meta = STATUS_META[pair.response.status]

  return (
    <div className="flex items-center gap-2.5">
      <span className="hidden text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 md:inline">
        Sample
      </span>
      <Select value={venue} onValueChange={(value) => onSelect(value as FixtureName)}>
        <SelectTrigger aria-label="Sample fixture" className="h-10 min-w-[196px]">
          <span className="flex items-center gap-2.5">
            <span className={cn("size-2 rounded-full shadow-sm", TONE_ACCENT[meta.tone].dot)} />
            <span className="font-semibold text-slate-900">{LABELS[venue]}</span>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 tabular-nums">
              {pair.response.feasibleCount} / {pair.response.assignmentCount}
            </span>
          </span>
        </SelectTrigger>
        <SelectContent align="end">
          {FIXTURE_NAMES.map((name) => {
            const itemPair = FIXTURES[name]
            const itemMeta = STATUS_META[itemPair.response.status]
            return (
              <SelectItem key={name} value={name}>
                <span className="flex w-full items-center gap-2.5">
                  <span className={cn("size-2 rounded-full", TONE_ACCENT[itemMeta.tone].dot)} />
                  <span className="flex-1 font-medium">{LABELS[name]}</span>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                    {itemPair.response.feasibleCount} / {itemPair.response.assignmentCount}
                  </span>
                </span>
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>
    </div>
  )
}
