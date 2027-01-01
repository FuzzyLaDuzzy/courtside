/**
 * Requests to ESPN's public NBA API, made straight from the app for the everyday screens so they
 * never wait for a sleeping server.
 */
import { ApiError, awaitEarly, buildUrl, type RequestOptions, takeEarly } from '@/api/client'

export { ESPN_CORE, ESPN_PLAYERS, ESPN_SITE, ESPN_STORIES, ESPN_WEB } from './urls'

const TIMEOUT_MS = 10_000
/** How long an answer that has started may take to arrive: a whole month is ~350 KB, slow on a weak signal. */
const BODY_TIMEOUT_MS = 30_000
const RETRY_DELAY_MS = 400
/** Worth one more try, as on the server (backend/app/providers/espn/client.py). */
const RETRYABLE = new Set([429, 502, 503, 504])

type Params = Record<string, string | number | undefined>

/** A failure another attempt could fix. */
class Retryable extends Error {
  constructor(readonly error: ApiError) {
    super(error.message)
  }
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

async function attempt(url: string, fresh: boolean, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController()
  let timedOut = false
  const giveUp = () => {
    timedOut = true
    controller.abort()
  }
  let timer = setTimeout(giveUp, TIMEOUT_MS)
  const forwardAbort = () => controller.abort()
  signal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    let response: Response
    try {
      // A plain GET with no custom headers: ESPN allows any origin, so there's no preflight.
      response = await fetch(url, { signal: controller.signal, cache: fresh ? 'no-cache' : 'default' })
    } catch (error) {
      if (signal?.aborted) throw error
      if (timedOut) throw new Retryable(new ApiError('timeout', 'ESPN took too long'))
      throw new Retryable(isOffline() ? new ApiError('offline', 'You are offline') : new ApiError('network', 'Could not reach ESPN'))
    }

    if (response.status === 400 || response.status === 404) throw new ApiError('not_found', 'ESPN has no data for this', response.status)
    const failed = new ApiError('server', `ESPN returned ${response.status}`, response.status)
    if (RETRYABLE.has(response.status)) throw new Retryable(failed)
    if (!response.ok) throw failed

    clearTimeout(timer)
    timer = setTimeout(giveUp, BODY_TIMEOUT_MS)
    try {
      return await response.json()
    } catch (error) {
      if (signal?.aborted) throw error
      if (timedOut) throw new ApiError('timeout', 'ESPN stopped answering')
      throw new ApiError('server', 'ESPN sent an unreadable response', response.status)
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', forwardAbort)
  }
}

/**
 * GET an ESPN URL and return its JSON as-is (the mappers in this folder read it).
 * Unlike the server's requests, these never count toward the "Waking up the server" banner.
 */
export async function espnJSON(url: string, params?: Params, options: RequestOptions = {}): Promise<unknown> {
  const { signal, fresh = false } = options
  const full = buildUrl('', params, url)

  const early = fresh ? undefined : takeEarly(full)
  if (early) {
    try {
      return await awaitEarly(early, TIMEOUT_MS, signal)
    } catch (error) {
      if (signal?.aborted || error instanceof ApiError) throw error
      // It failed (network or HTTP error): ask again below, which reports the error properly.
    }
  }

  for (let tries = 0; ; tries++) {
    if (signal?.aborted) throw signal.reason
    try {
      return await attempt(full, fresh, signal)
    } catch (error) {
      if (!(error instanceof Retryable)) throw error
      if (tries >= 1) throw error.error
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }
  }
}
