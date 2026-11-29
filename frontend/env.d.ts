/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Courtside API. Defaults to "/api" (same origin, proxied in dev). */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
