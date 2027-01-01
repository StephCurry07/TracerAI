/// <reference types="vite/client" />

/**
 * The one browser-visible setting. Only `VITE_`-prefixed values reach the
 * bundle, which is deliberate: the credential variables are `TRACER_*` and stay
 * on the backend, so they cannot leak into shipped JavaScript.
 */
interface ImportMetaEnv {
  /** Absolute backend base URL when the two halves are deployed separately. */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
