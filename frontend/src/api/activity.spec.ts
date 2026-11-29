import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { slowRequests, trackSlow } from './activity'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('trackSlow', () => {
  it('ignores requests that finish quickly', async () => {
    const done = trackSlow(Promise.resolve('ok'), 5000)
    await expect(done).resolves.toBe('ok')
    await vi.advanceTimersByTimeAsync(6000)
    expect(slowRequests.value).toBe(0)
  })

  it('counts a request as slow while it is still pending, then clears it', async () => {
    let finish!: (value: string) => void
    const pending = trackSlow(new Promise<string>((resolve) => (finish = resolve)), 5000)
    await vi.advanceTimersByTimeAsync(5000)
    expect(slowRequests.value).toBe(1)
    finish('late')
    await expect(pending).resolves.toBe('late')
    expect(slowRequests.value).toBe(0)
  })

  it('clears the count when a slow request fails', async () => {
    let fail!: (error: Error) => void
    const pending = trackSlow(new Promise<string>((_, reject) => (fail = reject)), 5000).catch((e: Error) => e.message)
    await vi.advanceTimersByTimeAsync(5000)
    expect(slowRequests.value).toBe(1)
    fail(new Error('boom'))
    await expect(pending).resolves.toBe('boom')
    expect(slowRequests.value).toBe(0)
  })
})
