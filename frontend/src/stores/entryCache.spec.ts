import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api'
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
})
