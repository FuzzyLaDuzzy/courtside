import { reactive } from 'vue'
import { type ApiError, toApiError } from '@/api'
import { showingSavedCopy } from '@/api/activity'
import { readSaved, writeSaved } from '@/lib/savedData'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface Entry<T> {
  data: T | null
  status: LoadStatus
  error: ApiError | null
  updatedAt: number | null
  /** `data` is a copy saved on this device on an earlier visit, shown until fresh data arrives. */
  saved: boolean
}

/** Keep the last copies on the device: `kind` names them, `limit` is how many keys to keep. */
export interface SaveOptions {
  kind: string
  limit: number
}

/** Later, when the browser has nothing else to do (saving a copy is a big JSON write). */
function whenIdle(fn: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 2000 })
  else setTimeout(fn, 200)
}

const EMPTY: Readonly<Entry<never>> = Object.freeze({ data: null, status: 'idle', error: null, updatedAt: null, saved: false })

/**
 * Keyed request cache for Pinia stores: one in-flight request per key, and
 * previously loaded data stays visible while a refresh runs or after it fails.
 * With `save`, the first load of a key starts from the copy saved on an earlier visit.
 */
export function createEntryCache<T>(fetcher: (key: string, options: { fresh: boolean }) => Promise<T>, save?: SaveOptions) {
  const entries = reactive({}) as Record<string, Entry<T>>
  const inflight = new Map<string, Promise<void>>()

  function get(key: string): Readonly<Entry<T>> {
    return entries[key] ?? EMPTY
  }

  function load(key: string, { fresh = false }: { fresh?: boolean } = {}): Promise<void> {
    const pending = inflight.get(key)
    if (pending) return pending

    if (!entries[key]) {
      const copy = save ? readSaved<T>(save.kind, key) : null
      entries[key] = { data: copy?.data ?? null, status: 'idle', error: null, updatedAt: copy?.savedAt ?? null, saved: copy !== null }
      if (copy && save) showingSavedCopy(`${save.kind}:${key}`, copy.savedAt)
    }
    const entry = entries[key]! // the reactive proxy, so writes below re-render
    entry.status = 'loading'

    const request = fetcher(key, { fresh })
      .then((data) => {
        entry.data = data
        entry.error = null
        entry.status = 'ready'
        entry.updatedAt = Date.now()
        if (save) {
          if (entry.saved) showingSavedCopy(`${save.kind}:${key}`, null)
          const savedAt = entry.updatedAt
          whenIdle(() => writeSaved(save.kind, key, data, save.limit, savedAt))
        }
        entry.saved = false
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
