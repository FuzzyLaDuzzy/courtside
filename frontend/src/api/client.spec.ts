import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, buildUrl, getJSON } from './client'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('buildUrl', () => {
  it('appends defined params only', () => {
    const url = new URL(buildUrl('/scoreboard', { date: '20261128', empty: '', none: undefined }, '/api'))
    expect(url.pathname).toBe('/api/scoreboard')
    expect([...url.searchParams.keys()]).toEqual(['date'])
  })

  it('supports an absolute API base', () => {
    expect(buildUrl('/health', undefined, 'https://api.example.test/api')).toBe('https://api.example.test/api/health')
  })
})

describe('getJSON', () => {
  it('returns parsed JSON and honours fresh', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getJSON('/health', undefined, { fresh: true })).resolves.toEqual({ ok: true })
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ cache: 'no-cache' })
  })

  it.each([
    [404, 'not_found'],
    [502, 'server'],
  ])('maps HTTP %i to %s', async (status, kind) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status })))
    await expect(getJSON('/x')).rejects.toMatchObject({ kind, status })
  })

  it('maps a failed fetch to a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = await getJSON('/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('network')
  })

  it('times out', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      ),
    )
    const pending = getJSON('/slow', undefined, { timeoutMs: 1000 }).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await pending).toMatchObject({ kind: 'timeout' })
  })

  it('rejects unreadable bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 200 })))
    await expect(getJSON('/x')).rejects.toMatchObject({ kind: 'server' })
  })
})
