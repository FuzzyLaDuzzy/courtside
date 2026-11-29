import { trackSlow } from './activity'

export type ApiErrorKind = 'offline' | 'timeout' | 'network' | 'not_found' | 'server'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

export interface RequestOptions {
  signal?: AbortSignal
  /** Revalidate with the server instead of reusing the browser's HTTP cache. */
  fresh?: boolean
  timeoutMs?: number
}

type Params = Record<string, string | number | undefined | null>

const BASE = (import.meta.env.VITE_API_BASE ?? '/api').replace(/\/+$/, '')

export function buildUrl(path: string, params?: Params, base = BASE): string {
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin
  const url = new URL(`${base}${path}`, origin)
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  return url.toString()
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export async function getJSON<T>(path: string, params?: Params, options: RequestOptions = {}): Promise<T> {
  // Generous: a sleeping free-tier server can take most of a minute to wake up.
  const { signal, fresh = false, timeoutMs = 45_000 } = options
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })

  let response: Response
  try {
    response = await trackSlow(
      fetch(buildUrl(path, params), {
        signal: controller.signal,
        cache: fresh ? 'no-cache' : 'default',
        headers: { Accept: 'application/json' },
      }),
    )
  } catch (error) {
    if (signal?.aborted) throw error
    if (timedOut) throw new ApiError('timeout', 'The request took too long')
    if (isOffline()) throw new ApiError('offline', 'You are offline')
    throw new ApiError('network', 'Could not reach Courtside')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }

  if (response.status === 404) throw new ApiError('not_found', 'Not found', 404)
  if (!response.ok) throw new ApiError('server', `Server error (${response.status})`, response.status)
  try {
    return (await response.json()) as T
  } catch {
    throw new ApiError('server', 'The server sent an unreadable response', response.status)
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  return new ApiError('network', error instanceof Error ? error.message : 'Unknown error')
}
