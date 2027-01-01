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

export const TONE_ACCENT: Record<Tone, { glow: string; badge: string; dot: string }> = {
  muted: {
    glow: "rgba(148, 163, 184, 0.22)",
    badge: "border-slate-200 bg-slate-100/90 text-slate-600",
    dot: "bg-slate-400",
  },
  uncertain: {
    glow: "rgba(245, 158, 11, 0.20)",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
  },
  verified: {
    glow: "rgba(16, 185, 129, 0.20)",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  rejected: {
    glow: "rgba(244, 63, 94, 0.18)",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
  conflict: {
    glow: "rgba(139, 92, 246, 0.20)",
    badge: "border-violet-200 bg-violet-50 text-violet-700",
    dot: "bg-violet-500",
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
