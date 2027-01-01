import type { SolveRequest } from "@/api/contracts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatOffsets } from "@/lib/decision"

function EvidenceId({ id }: { id: string }) {
  return (
    <span className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-muted">
      {id}
    </span>
  )
}

interface EvidenceRailProps {
  snapshot: SolveRequest
}

export function EvidenceRail({ snapshot }: EvidenceRailProps) {
  const { departures, arrivals, witness, calibration, clock } = snapshot

  return (
    <aside aria-label="Evidence" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Evidence</h2>
        <span className="text-[11px] text-muted">Read-only scaffold</span>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Desk · Camera A</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {departures.map((departure) => (
            <div key={departure.id} className="rounded-lg border border-line bg-canvas p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <EvidenceId id={departure.id} />
                <span className="font-mono text-xs text-muted tabular-nums">{departure.time}</span>
              </div>
              <p className="mt-2 text-ink">
                <span className="font-medium capitalize">{departure.marking}</span> sticker → {departure.item}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Dock · Camera B</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {arrivals.map((arrival) => (
            <div key={arrival.id} className="rounded-lg border border-line bg-canvas p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <EvidenceId id={arrival.id} />
                <span className="font-mono text-xs text-muted tabular-nums">{arrival.time}</span>
              </div>
              <p className="mt-2 text-ink">{arrival.destination} van</p>
              <p className="mt-1 text-xs text-muted">Back visible · marking unknown</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Witness</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {witness ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <EvidenceId id={witness.id} />
                <span className="text-[11px] text-muted">Soft evidence</span>
              </div>
              <blockquote className="text-ink">“{witness.text}”</blockquote>
              <p className="text-xs text-muted">Annotation only · never changes feasibility</p>
            </div>
          ) : (
            <p className="text-muted">No witness statement</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Clock & calibration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <EvidenceId id={clock.id} />
            <span className="font-mono text-xs text-muted tabular-nums">{formatOffsets(clock.offsets)}</span>
          </div>
          {calibration ? (
            <div className="rounded-lg border border-line bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <EvidenceId id={calibration.id} />
                <span className="font-mono text-xs text-muted tabular-nums">
                  {formatOffsets(calibration.offsets)}
                </span>
              </div>
              <p className="mt-2 text-xs text-muted">
                {calibration.timeA && calibration.timeB
                  ? `Exact flash · A ${calibration.timeA} · B ${calibration.timeB}`
                  : "Blurred calibration range"}
              </p>
            </div>
          ) : (
            <p className="text-muted">No calibration applied</p>
          )}
        </CardContent>
      </Card>
    </aside>
  )
}
