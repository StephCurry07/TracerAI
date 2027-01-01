import type { SolveRequest, SolveResult } from "@/api/contracts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatOffsets } from "@/lib/decision"

interface ReasonPanelProps {
  snapshot: SolveRequest
  result: SolveResult
}

export function ReasonPanel({ snapshot, result }: ReasonPanelProps) {
  return (
    <aside aria-label="Reasoning" className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Reasoning</h2>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Resolving offsets</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="font-mono text-lg text-ink tabular-nums">{formatOffsets(result.resolvingOffsets)}</p>
          <p className="text-xs text-muted">
            Offsets at which every surviving assignment agrees on the {snapshot.target.destination} load.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Next observation</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted">
          Grounded claim templates and the decisive calculation land in CP2.
        </CardContent>
      </Card>
    </aside>
  )
}
