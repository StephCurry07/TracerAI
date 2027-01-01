import type {
  Claim,
  ExplanationResponse,
  ExtractionResponse,
  ManifestEntry,
  SolveRequest,
  SolveResult,
} from "./contracts"

export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown

  constructor(status: number, detail: unknown, message?: string) {
    super(message ?? `Request failed with status ${status}`)
    this.name = "ApiError"
    this.status = status
    this.detail = detail
  }
}

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error
    }
    throw new ApiError(0, null, "Backend unreachable")
  }

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? (payload as { detail: unknown }).detail
        : payload
    throw new ApiError(response.status, detail)
  }
  return payload as T
}

export function solveSnapshot(snapshot: SolveRequest, signal?: AbortSignal): Promise<SolveResult> {
  return requestJson<SolveResult>("/api/solve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(snapshot),
    signal,
  })
}

export function explainSnapshot(
  snapshot: SolveRequest,
  signal?: AbortSignal,
): Promise<ExplanationResponse> {
  return requestJson<ExplanationResponse>("/api/explain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(snapshot),
    signal,
  })
}

export interface ExtractionInput {
  files: File[]
  manifest: ManifestEntry[]
  witnessText?: string
}

export async function extractObservations(
  input: ExtractionInput,
  signal?: AbortSignal,
): Promise<ExtractionResponse> {
  const form = new FormData()
  input.files.forEach((file) => form.append("files", file))
  form.append("manifest", JSON.stringify(input.manifest))
  if (input.witnessText) {
    form.append("witness", input.witnessText)
  }
  return requestJson<ExtractionResponse>("/api/extract", {
    method: "POST",
    body: form,
    signal,
  })
}

export function claimsToPlainText(claims: Claim[]): string {
  return claims.map((claim) => claim.text).join("\n")
}
