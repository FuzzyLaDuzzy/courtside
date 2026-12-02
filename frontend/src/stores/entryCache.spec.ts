import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api'
import { oldestSavedCopy } from '@/api/activity'
import { readSaved, writeSaved } from '@/lib/savedData'
import { useMemoryStorage } from '@/testing/memoryStorage'
import { createEntryCache } from './entryCache'

describe('createEntryCache', () => {
  it('loads, stores and timestamps data', async () => {
    const cache = createEntryCache(async (key) => `value:${key}`)
    expect(cache.get('a').status).toBe('idle')
    const pending = cache.load('a')
    expect(cache.get('a').status).toBe('loading')
    await pending
    expect(cache.get('a')).toMatchObject({ data: 'value:a', status: 'ready', error: null })
    expect(cache.get('a').updatedAt).toBeTypeOf('number')
  })

  it('shares one request between concurrent loads of the same key', async () => {
    const fetcher = vi.fn(async () => 1)
    const cache = createEntryCache(fetcher)
    await Promise.all([cache.load('k'), cache.load('k'), cache.load('k')])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('keeps the previous data when a refresh fails', async () => {
    let fail = false
    const cache = createEntryCache(async () => {
      if (fail) throw new ApiError('offline', 'You are offline')
      return 'good'
    })
    await cache.load('k')
    fail = true
    await cache.load('k', { fresh: true })
    expect(cache.get('k')).toMatchObject({ data: 'good', status: 'error' })
    expect(cache.get('k').error?.kind).toBe('offline')
  })

  it('passes the fresh flag through', async () => {
    const fetcher = vi.fn(async () => 1)
    const cache = createEntryCache(fetcher)
    await cache.load('k', { fresh: true })
    expect(fetcher).toHaveBeenCalledWith('k', { fresh: true })
  })

  describe('with saved copies', () => {
    beforeEach(() => void useMemoryStorage())
    afterEach(() => vi.unstubAllGlobals())

    it('shows the copy saved last time at once, then replaces and saves the fresh data', async () => {
      writeSaved('test', 'k', 'saved', 3, 1_000)
      let finish!: (value: string) => void
      const cache = createEntryCache(() => new Promise<string>((resolve) => (finish = resolve)), { kind: 'test', limit: 3 })
      const pending = cache.load('k')
      expect(cache.get('k')).toMatchObject({ data: 'saved', status: 'loading', saved: true, updatedAt: 1_000 })
      expect(oldestSavedCopy.value).toBe(1_000)
      finish('fresh')
      await pending
      expect(cache.get('k')).toMatchObject({ data: 'fresh', status: 'ready', saved: false })
      expect(oldestSavedCopy.value).toBeNull()
      await new Promise((resolve) => setTimeout(resolve, 250)) // saved once the browser is idle
      expect(readSaved('test', 'k')?.data).toBe('fresh')
    })

    it('keeps showing the saved copy when the server cannot be reached', async () => {
      writeSaved('test', 'k', 'saved', 3, 1_000)
      const cache = createEntryCache(
        async () => {
          throw new ApiError('timeout', 'The request took too long')
        },
        { kind: 'test', limit: 3 },
      )
      await cache.load('k')
      expect(cache.get('k')).toMatchObject({ data: 'saved', status: 'error', saved: true })
    })

    it('saves nothing without the option', async () => {
      await createEntryCache(async () => 'value').load('k')
      expect(readSaved('test', 'k')).toBeNull()
    })
  })
})
