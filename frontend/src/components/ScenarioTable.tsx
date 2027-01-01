import type { SolveResult } from "@/api/contracts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface ScenarioTableProps {
  result: SolveResult
}

export function ScenarioTable({ result }: ScenarioTableProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>All candidate scenarios</CardTitle>
        <p className="text-sm text-muted">
          {result.scenarios.length} timing scenarios in this sample · assignment grouping, violations and rejected
          rows land in CP2.
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid h-28 place-items-center rounded-lg border border-dashed border-line bg-canvas text-xs text-muted">
          Scenario table scaffold
        </div>
      </CardContent>
    </Card>
  )
}
