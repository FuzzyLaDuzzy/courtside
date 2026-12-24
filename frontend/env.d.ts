/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Courtside API. Defaults to "/api" (same origin, proxied in dev). */
  readonly VITE_API_BASE?: string
  /** "true" in Android builds that have google-services.json, so game alerts can work. */
  readonly VITE_ANDROID_PUSH?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
