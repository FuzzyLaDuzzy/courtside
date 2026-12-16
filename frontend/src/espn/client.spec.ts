import { afterEach, describe, expect, it, vi } from 'vitest'
import { slowRequests } from '@/api/activity'
import { ESPN_SITE, espnJSON } from './client'

const SCOREBOARD = `${ESPN_SITE}/scoreboard`

afterEach(() => {
  delete window.__courtsideEarly
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('espnJSON', () => {
  it('returns ESPN JSON and never counts toward the slow-server banner', async () => {
    vi.useFakeTimers()
    let answer: (r: Response) => void = () => {}
    const fetchMock = vi.fn((_url: string) => new Promise<Response>((resolve) => (answer = resolve)))
    vi.stubGlobal('fetch', fetchMock)
    const result = espnJSON(SCOREBOARD, { dates: '20261127' })
    await vi.advanceTimersByTimeAsync(6_000)
    expect(slowRequests.value).toBe(0)
    answer(json({ events: [] }))
    await expect(result).resolves.toEqual({ events: [] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe(`${SCOREBOARD}?dates=20261127`)
  })

  it('asks for a fresh copy when fresh is set', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({}))
    vi.stubGlobal('fetch', fetchMock)
    await espnJSON(SCOREBOARD, undefined, { fresh: true })
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ cache: 'no-cache' })
  })

  it.each([[400], [404]])('maps HTTP %i to not_found without retrying', async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(json({}, status))
    vi.stubGlobal('fetch', fetchMock)
    await expect(espnJSON(SCOREBOARD)).rejects.toMatchObject({ kind: 'not_found', status })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([[429], [502], [503], [504]])('retries HTTP %i once, then fails as server', async (status) => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json({}, status)))
    vi.stubGlobal('fetch', fetchMock)
    await expect(espnJSON(SCOREBOARD)).rejects.toMatchObject({ kind: 'server', status })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gets the answer when the retry works', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json({ ok: 1 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(espnJSON(SCOREBOARD)).resolves.toEqual({ ok: 1 })
  })

  it('retries a network error once, then reports offline when the device is offline', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('navigator', { onLine: false })
    await expect(espnJSON(SCOREBOARD)).rejects.toMatchObject({ kind: 'offline' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports a network error when online', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(espnJSON(SCOREBOARD)).rejects.toMatchObject({ kind: 'network' })
  })

  it('gives up an attempt after 10 seconds', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = espnJSON(SCOREBOARD).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_500)
    expect(await result).toMatchObject({ kind: 'timeout' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up on an answer that starts but never finishes', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"events":['))
          init?.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')))
        },
      })
      return new Response(body)
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = espnJSON(SCOREBOARD).catch((error: unknown) => error)
    let settled = false
    void result.then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(29_000) // a slow phone may still be downloading a whole month
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(settled).toBe(true)
    expect(await result).toMatchObject({ kind: 'timeout' })
    expect(fetchMock).toHaveBeenCalledTimes(1) // the server answers now, rather than another long wait
  })

  it('stops reading when the screen cancels', async () => {
    const screen = new AbortController()
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')))
        },
      })
      return new Response(body)
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = espnJSON(SCOREBOARD, undefined, { signal: screen.signal }).catch((error: unknown) => error)
    await new Promise((resolve) => setTimeout(resolve))
    screen.abort()
    expect(await result).toMatchObject({ name: 'AbortError' })
  })

  it('takes over a request index.html already started', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    window.__courtsideEarly = { [`${SCOREBOARD}?dates=20261127`]: Promise.resolve({ early: true }) }
    await expect(espnJSON(SCOREBOARD, { dates: '20261127' })).resolves.toEqual({ early: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks ESPN itself when that early request failed', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ fresh: true }))
    vi.stubGlobal('fetch', fetchMock)
    window.__courtsideEarly = { [SCOREBOARD]: Promise.reject(new Error('503')) }
    await expect(espnJSON(SCOREBOARD)).resolves.toEqual({ fresh: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not take over an early request for a refresh', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ fresh: true }))
    vi.stubGlobal('fetch', fetchMock)
    window.__courtsideEarly = { [SCOREBOARD]: Promise.resolve({ early: true }) }
    await expect(espnJSON(SCOREBOARD, undefined, { fresh: true })).resolves.toEqual({ fresh: true })
  })

  it('reports an unreadable response as a server error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json', { status: 200 })))
    await expect(espnJSON(SCOREBOARD)).rejects.toMatchObject({ kind: 'server' })
  })
})
