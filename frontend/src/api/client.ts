import { trackSlow } from './activity'

export type ApiErrorKind =
  | 'offline'
  | 'timeout'
  | 'network'
  | 'not_found'
  | 'rate_limited'
  | 'unavailable'
  | 'invalid'
  | 'server'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  /** Seconds to wait, when the server sent Retry-After (429). */
  readonly retryAfter?: number

  constructor(kind: ApiErrorKind, message: string, status?: number, retryAfter?: number) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.retryAfter = retryAfter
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

const KIND_BY_STATUS: Record<number, ApiErrorKind> = {
  404: 'not_found',
  422: 'invalid',
  429: 'rate_limited',
  503: 'unavailable',
}

async function errorFrom(response: Response): Promise<ApiError> {
  let detail = ''
  try {
    const body = (await response.json()) as { detail?: unknown }
    if (typeof body.detail === 'string') detail = body.detail
  } catch {
    /* no JSON body */
  }
  const kind = KIND_BY_STATUS[response.status] ?? 'server'
  const retryAfter = Number(response.headers.get('Retry-After')) || undefined
  return new ApiError(kind, detail || (kind === 'not_found' ? 'Not found' : `Server error (${response.status})`), response.status, retryAfter)
}

async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  { params, body, ...options }: RequestOptions & { params?: Params; body?: unknown } = {},
): Promise<T> {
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
        method,
        signal: controller.signal,
        cache: fresh || method !== 'GET' ? 'no-cache' : 'default',
        headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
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

  if (!response.ok) throw await errorFrom(response)
  try {
    return (await response.json()) as T
  } catch {
    throw new ApiError('server', 'The server sent an unreadable response', response.status)
  }
}

export function getJSON<T>(path: string, params?: Params, options: RequestOptions = {}): Promise<T> {
  return request<T>('GET', path, { ...options, params })
}

export function postJSON<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<T> {
  return request<T>('POST', path, { ...options, body })
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  return new ApiError('network', error instanceof Error ? error.message : 'Unknown error')
}
