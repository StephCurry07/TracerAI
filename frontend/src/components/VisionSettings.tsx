import { useEffect, useState } from 'react'

/** Shape of GET/POST/DELETE /api/extract/provider. Never carries the key. */
type VisionStatus = {
  provider: string
  model: string | null
  baseUrl: string | null
  hasKey: boolean
  keySource: 'ui' | 'env' | 'none'
  fallback: string | null
  lastReader: string | null
  lastFallbackReason: string | null
}

const PROVIDERS = ['classical', 'gemini', 'openai', 'null'] as const

function describe(status: VisionStatus): string {
  const parts = [status.provider]
  if (status.model) parts.push(status.model)
  parts.push(
    status.keySource === 'ui'
      ? 'key set in this session'
      : status.keySource === 'env'
        ? 'key from environment'
        : 'no key',
  )
  if (status.fallback) parts.push(`fallback ${status.fallback}`)
  return parts.join(' · ')
}

/**
 * Quiet, collapsible reader settings.
 *
 * The point is that no screen has to guess which reader ran: the same status
 * that drives this panel is what the review badge reads. The key is posted once
 * and lives in the backend's memory — it is never read back, so the field is
 * always blank on load.
 */
export function VisionSettings() {
  const [status, setStatus] = useState<VisionStatus | null>(null)
  const [provider, setProvider] = useState('classical')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [fallback, setFallback] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = (next: VisionStatus) => {
    setStatus(next)
    setProvider(next.provider)
    setModel(next.model ?? '')
    setBaseUrl(next.baseUrl ?? '')
    setFallback(next.fallback ?? '')
    setApiKey('')
  }

  useEffect(() => {
    let alive = true
    fetch('/api/extract/provider')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (alive && data) apply(data as VisionStatus)
      })
      .catch(() => {
        if (alive) setNote('Backend unreachable; the reader is not reported.')
      })
    return () => {
      alive = false
    }
  }, [])

  const save = async () => {
    setBusy(true)
    setNote(null)
    try {
      const response = await fetch('/api/extract/provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model: model || null,
          apiKey: apiKey || null,
          baseUrl: baseUrl || null,
          fallback: fallback || null,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        setNote(
          typeof body?.detail === 'string'
            ? body.detail
            : 'The reader was rejected; the previous one is still active.',
        )
        return
      }
      apply(body as VisionStatus)
      setNote('Saved. This process only; lost on restart.')
    } catch {
      setNote('Backend unreachable; nothing changed.')
    } finally {
      setBusy(false)
    }
  }

  const clear = async () => {
    setBusy(true)
    setNote(null)
    try {
      const response = await fetch('/api/extract/provider', { method: 'DELETE' })
      const body = await response.json().catch(() => null)
      if (response.ok && body) {
        apply(body as VisionStatus)
        setNote('Cleared; back to the environment default.')
      }
    } catch {
      setNote('Backend unreachable; nothing changed.')
    } finally {
      setBusy(false)
    }
  }

  const clearCache = async () => {
    setBusy(true)
    setNote(null)
    try {
      const response = await fetch('/api/extract/cache', { method: 'DELETE' })
      const body = await response.json().catch(() => null)
      setNote(
        response.ok && body
          ? `Cache cleared: ${body.removed} stored extraction(s) removed.`
          : 'Backend unreachable; nothing changed.',
      )
    } catch {
      setNote('Backend unreachable; nothing changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="vision-reader">
      <summary>
        Vision reader{' '}
        <span className="m">{status ? describe(status) : 'not reported'}</span>
      </summary>

      <div className="vision-reader-body">
        <p className="m">
          Extraction uses one reader at a time. A model reader keeps the no-model
          reader behind it, and any fallback is named in the review screen — it is
          never silent.
        </p>

        <label className="upload-label" htmlFor="vision-provider">
          <span>Provider</span>
          <select
            id="vision-provider"
            value={provider}
            onChange={(event) => setProvider(event.target.value)}
          >
            {PROVIDERS.map((value) => (
              <option key={value} value={value}>
                {value === 'null' ? 'null (manual entry only)' : value}
              </option>
            ))}
          </select>
        </label>

        <label className="upload-label" htmlFor="vision-model">
          <span>
            Model <span className="m">(model providers only)</span>
          </span>
          <input
            id="vision-model"
            type="text"
            placeholder="gemini-3.5-flash-lite"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
        </label>

        <label className="upload-label" htmlFor="vision-key">
          <span>
            API key{' '}
            <span className="m">
              (kept in backend memory; never read back)
            </span>
          </span>
          <input
            id="vision-key"
            type="password"
            autoComplete="off"
            placeholder={status?.hasKey ? 'already set — leave blank to keep' : 'not set'}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>

        <label className="upload-label" htmlFor="vision-base">
          <span>
            Base URL <span className="m">(optional)</span>
          </span>
          <input
            id="vision-base"
            type="text"
            placeholder="default for the provider"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        </label>

        <label className="upload-label" htmlFor="vision-fallback">
          <span>
            Fallback <span className="m">(blank = classical behind a model)</span>
          </span>
          <input
            id="vision-fallback"
            type="text"
            placeholder="classical"
            value={fallback}
            onChange={(event) => setFallback(event.target.value)}
          />
        </label>

        <div className="upload-actions">
          <button type="button" className="solid" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save reader'}
          </button>
          <button type="button" className="tx" disabled={busy} onClick={() => void clear()}>
            Clear
          </button>
          <button
            type="button"
            className="tx"
            disabled={busy}
            onClick={() => void clearCache()}
          >
            Clear cache
          </button>
        </div>

        <p className="m">
          A cached reading belongs to the reader that produced it, so switch
          reader and clear the cache together. The backend also clears it at
          startup unless <code>TRACER_CACHE_PURGE_ON_START=0</code>.
        </p>

        {status?.lastReader ? (
          <p className="m">
            Last stills were read by <strong>{status.lastReader}</strong>
            {status.lastFallbackReason ? ` after: ${status.lastFallbackReason}` : ''}
          </p>
        ) : null}
        {note ? <p className="hint">{note}</p> : null}
      </div>
    </details>
  )
}
