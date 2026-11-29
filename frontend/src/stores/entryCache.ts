import { reactive } from 'vue'
import { type ApiError, toApiError } from '@/api'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface Entry<T> {
  data: T | null
  status: LoadStatus
  error: ApiError | null
  updatedAt: number | null
}

const EMPTY: Readonly<Entry<never>> = Object.freeze({ data: null, status: 'idle', error: null, updatedAt: null })

/**
 * Keyed request cache for Pinia stores: one in-flight request per key, and
 * previously loaded data stays visible while a refresh runs or after it fails.
 */
export function createEntryCache<T>(fetcher: (key: string, options: { fresh: boolean }) => Promise<T>) {
  const entries = reactive({}) as Record<string, Entry<T>>
  const inflight = new Map<string, Promise<void>>()

  function get(key: string): Readonly<Entry<T>> {
    return entries[key] ?? EMPTY
  }

  function load(key: string, { fresh = false }: { fresh?: boolean } = {}): Promise<void> {
    const pending = inflight.get(key)
    if (pending) return pending

    if (!entries[key]) entries[key] = { data: null, status: 'idle', error: null, updatedAt: null }
    const entry = entries[key]! // the reactive proxy, so writes below re-render
    entry.status = 'loading'

    const request = fetcher(key, { fresh })
      .then((data) => {
        entry.data = data
        entry.error = null
        entry.status = 'ready'
        entry.updatedAt = Date.now()
      })
      .catch((error: unknown) => {
        entry.error = toApiError(error)
        entry.status = 'error'
      })
      .finally(() => inflight.delete(key))

    inflight.set(key, request)
    return request
  }

  return { entries, get, load }
}
