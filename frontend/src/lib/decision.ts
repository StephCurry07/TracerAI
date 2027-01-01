import type { SolveRequest, SolveResult, Status } from "../api/contracts"

export type Tone = "muted" | "uncertain" | "verified" | "rejected" | "conflict"

export interface StatusMeta {
  label: string
  tone: Tone
  secondaryAction: string
}

export const STATUS_META: Record<Status, StatusMeta> = {
  INCOMPLETE: {
    label: "Incomplete",
    tone: "muted",
    secondaryAction: "Review the missing observation",
  },
  INCONCLUSIVE: {
    label: "Inconclusive",
    tone: "uncertain",
    secondaryAction: "Inspect a feasible scenario",
  },
  VERIFIED: {
    label: "Verified",
    tone: "verified",
    secondaryAction: "Show calculation",
  },
  MISROUTED: {
    label: "Misrouted",
    tone: "rejected",
    secondaryAction: "Show rejected alternative",
  },
  INCONSISTENT: {
    label: "Inconsistent",
    tone: "conflict",
    secondaryAction: "Review constraints",
  },
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function formatOffsets(offsets: number[]): string {
  if (offsets.length === 0) return "None"
  return offsets.map((offset) => `+${offset} s`).join(", ")
}

export function decisionCopy(
  snapshot: SolveRequest,
  result: SolveResult,
): { headline: string; action: string } {
  const { destination, requiredItem } = snapshot.target

  switch (result.status) {
    case "INCOMPLETE":
      return {
        headline: "A required observation needs review.",
        action: "Review the missing observation before acting.",
      }
    case "INCONCLUSIVE":
      return {
        headline: `Either case could be in the ${destination} van.`,
        action: `Seek an observation that identifies the ${destination} load.`,
      }
    case "VERIFIED":
      return {
        headline: `${capitalize(requiredItem)} confirmed in the ${destination} van.`,
        action: "Do not recall.",
      }
    case "MISROUTED": {
      const actualItem = result.possibleItems[0] ?? "wrong item"
      return {
        headline: `The ${destination} van has the ${actualItem}.`,
        action: "Recall the van.",
      }
    }
    case "INCONSISTENT":
      return {
        headline: "No route fits the current evidence.",
        action: "Check timestamps, clock calibration and bounds.",
      }
  }
}
