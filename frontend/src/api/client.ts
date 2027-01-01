/**
 * Transport for the three FastAPI routes, with normalized errors.
 *
 * The functions here are deliberately stateless: the store owns revisions and
 * decides whether a response is still relevant (FRONTEND.md §6 "Requests and
 * race conditions"). Cancellation is passed in by the caller.
 */
import type {
  ApiErrorShape,
  ExplainResponse,
  ExtractResponse,
  ManifestEntry,
  SolveRequest,
  SolveResult,
} from './contracts'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

/**
 * Where the FastAPI process lives.
 *
 * Empty is the correct value for local development: the Vite dev server proxies
 * `/api` to the backend, so a same-origin relative path is right and hard-coding
 * a port would break the moment `TRACER_API_PORT` changes.
 *
 * Deployed, the two halves are separate sites and the browser needs an absolute
 * URL, so `VITE_API_URL` is set at **build** time — Vite inlines it into the
 * bundle, which means changing it later needs a rebuild, not a restart. Only the
 * `VITE_` prefix reaches the browser, which is why the name is not `TRACER_*`:
 * the credential variables stay on the server.
 */
function resolveBaseUrl(raw: string): string {
  const value = raw.trim().replace(/\/+$/, '')
  if (!value) return ''
  // A hosting platform hands out a bare `host` (Render's `fromService.property:
  // host`, for one), and a browser cannot use a URL with no scheme.
  if (/^https?:\/\//i.test(value)) return value
  return `https://${value}`
}

/** Absolute (deployed) or same-origin (dev) base URL, no trailing slash. */
export const API_BASE_URL = resolveBaseUrl(
  // A value written into the page at load time wins over the one frozen into the
  // bundle, so a prebuilt dist/ can be pointed at another backend by editing
  // dist/api-url.js. Empty in the normal case.
  (typeof window === 'undefined' ? undefined : window.__TRACER_API_URL__) ??
    import.meta.env.VITE_API_URL ??
    '',
)

/** Absolute (deployed) or same-origin (dev) URL for a backend path. */
export function apiUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${suffix}`
}

export class ApiError extends Error {
  status: number
  fieldErrors: Record<string, string>

  constructor(shape: ApiErrorShape) {
    super(shape.message)
    this.name = 'ApiError'
    this.status = shape.status
    this.fieldErrors = shape.fieldErrors
  }
}

/** Collapse a 422 detail array into `path -> message`. */
function readFieldErrors(body: unknown): Record<string, string> {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (!Array.isArray(detail)) return {}
  const errors: Record<string, string> = {}
  for (const item of detail) {
    if (typeof item !== 'object' || item === null) continue
    const loc = (item as { loc?: unknown }).loc
    const msg = (item as { msg?: unknown }).msg
    if (!Array.isArray(loc) || typeof msg !== 'string') continue
    const field = loc.filter((part) => part !== 'body').join('.')
    errors[field || 'request'] = msg
  }
  return errors
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  const detail = (body as { detail?: unknown } | null)?.detail
  const detailMessage =
    typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail
            .map((item) =>
              typeof item === 'object' && item !== null
                ? (item as { msg?: unknown }).msg
                : null,
            )
            .find((msg): msg is string => typeof msg === 'string') ?? null
        : null
  return new ApiError({
    status: response.status,
    message:
      detailMessage ??
      `Request failed with status ${response.status} ${response.statusText}`.trim(),
    fieldErrors: readFieldErrors(body),
  })
}

async function postJson<T>(
  path: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(apiUrl(path), {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError({
      status: 0,
      message: `The backend is unreachable at ${API_BASE_URL || 'localhost:8000'}.`,
      fieldErrors: {},
    })
  }
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as T
}

/** Deterministic verdict. Safe to run with the model API offline. */
export function solve(
  request: SolveRequest,
  signal?: AbortSignal,
): Promise<SolveResult> {
  return postJson<SolveResult>('/api/solve', request, signal)
}

/** Same snapshot in, grounded claims out. Never trusted before validation. */
export function explain(
  request: SolveRequest,
  signal?: AbortSignal,
): Promise<ExplainResponse> {
  return postJson<ExplainResponse>('/api/explain', request, signal)
}

/**
 * Multipart upload: the files in manifest order, one JSON manifest array, and
 * the optional witness sentence as operator text.
 */
export async function extract(
  uploads: { file: File; entry: ManifestEntry }[],
  witness: { text: string; id: string } | null,
  signal?: AbortSignal,
): Promise<ExtractResponse> {
  const form = new FormData()
  uploads.forEach(({ file }) => {
    form.append('files', file, file.name)
  })
  form.append(
    'manifest',
    JSON.stringify(uploads.map((upload) => upload.entry)),
  )
  if (witness && witness.text.trim().length > 0) {
    form.append('witness', witness.text)
    form.append('witness_id', witness.id)
  }

  let response: Response
  try {
    response = await fetch(apiUrl('/api/extract'), {
      method: 'POST',
      body: form,
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError({
      status: 0,
      message: `The backend is unreachable at ${API_BASE_URL || 'localhost:8000'}.`,
      fieldErrors: {},
    })
  }
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as ExtractResponse
}
