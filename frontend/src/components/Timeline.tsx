import type { SolveRequest } from "@/api/contracts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface TimelineProps {
  snapshot: SolveRequest
  inspectedOffset: number | null
  onInspectOffset: (offset: number) => void
}

export function Timeline({ snapshot, inspectedOffset, onInspectOffset }: TimelineProps) {
  const offsets = snapshot.clock.offsets

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle>Reconstruction timeline</CardTitle>
          <p className="mt-1 text-sm text-muted">
            Possible reconstruction · scaffold placeholder for the SVG canvas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Inspect offset preview">
          <span className="mr-1 text-xs text-muted">Inspect offset</span>
          {offsets.map((offset) => (
            <button
              key={offset}
              type="button"
              aria-pressed={inspectedOffset === offset}
              onClick={() => onInspectOffset(offset)}
              className={cn(
                "rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors",
                inspectedOffset === offset
                  ? "border-accent bg-accent/15 text-ink"
                  : "border-line text-muted hover:bg-white/5 hover:text-ink",
              )}
            >
              +{offset} s
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid h-56 place-items-center rounded-lg border border-dashed border-line bg-canvas text-center text-sm text-muted">
          <div className="space-y-1 px-4">
            <p className="font-medium text-ink">Desk lane · Dock lane</p>
            <p>Observed markers, corrected dock times and route replay will render here.</p>
            <p className="text-xs">Preview only — inspecting an offset never changes the global verdict.</p>
          </div>
        </div>
        <p className="text-xs text-muted">
          Inspecting{" "}
          <span className="font-mono text-ink tabular-nums">
            {inspectedOffset !== null ? `+${inspectedOffset} s` : "no offset"}
          </span>{" "}
          · recorded B times stay visible alongside corrected A-equivalent times.
        </p>
      </CardContent>
    </Card>
  )
}
