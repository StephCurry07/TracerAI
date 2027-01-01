import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function WhatIfPanel() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>What-if & evidence removal</CardTitle>
        <p className="text-sm text-muted">
          Calibration presets, simulated bounds (labeled as assumptions) and ablation controls land in CP3/CP4.
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid h-20 place-items-center rounded-lg border border-dashed border-line bg-canvas text-xs text-muted">
          What-if controls scaffold
        </div>
      </CardContent>
    </Card>
  )
}
