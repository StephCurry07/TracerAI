export type StageId = "overview" | "evidence" | "timeline" | "scenarios" | "reasoning"

export interface StageDefinition {
  id: StageId
  step: string
  label: string
  blurb: string
}

export const STAGES: StageDefinition[] = [
  { id: "overview", step: "01", label: "Decision", blurb: "Verdict and next observation" },
  { id: "evidence", step: "02", label: "Evidence", blurb: "Camera records and testimony" },
  { id: "timeline", step: "03", label: "Timeline", blurb: "Possible reconstructions" },
  { id: "scenarios", step: "04", label: "Scenarios", blurb: "Feasible and rejected routes" },
  { id: "reasoning", step: "05", label: "Reasoning", blurb: "Offsets, constraints, explanation" },
]
