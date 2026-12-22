/**
 * The last copy of each screen's data, kept on this device so the app can show it at once
 * (above all while a sleeping free-tier server wakes up) and swap in fresh data when it arrives.
 *
 * Copies belong to the build that saved them: a new version of the app starts clean instead of
 * reading data shaped for an older one. Each kind of data keeps only its most recent few copies.
 */

const BUILD: string = import.meta.env.VITE_BUILD_ID ?? 'dev'
const ROOT = 'courtside:saved:'
const PREFIX = `${ROOT}${BUILD}:`
/** Bigger copies aren't worth the storage (and the time to write them). */
const MAX_CHARS = 400_000

/** Each day's game ratings: saved by the scoreboard store, read back by src/espn when the app opens. */
export const SAVED_RATINGS = { kind: 'ratings', limit: 10 } as const

export interface SavedCopy<T> {
  data: T
  /** When it was saved (ms since epoch). */
  savedAt: number
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null // blocked (private mode, sandboxed frame)
  }
}

const itemKey = (kind: string, key: string) => `${PREFIX}${kind}:${key}`
const indexKey = (kind: string) => `${PREFIX}${kind}`

function readIndex(store: Storage, kind: string): string[] {
  try {
    const keys: unknown = JSON.parse(store.getItem(indexKey(kind)) ?? '[]')
    return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function readSaved<T>(kind: string, key: string): SavedCopy<T> | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(itemKey(kind, key))
    if (!raw) return null
    const copy = JSON.parse(raw) as { t?: unknown; d?: unknown }
    if (typeof copy.t !== 'number' || copy.d === undefined || copy.d === null) return null
    return { data: copy.d as T, savedAt: copy.t }
  } catch {
    return null
  }
}

/** Save `data` as the latest copy for `key`, keeping the `limit` most recent keys of this kind. */
export function writeSaved(kind: string, key: string, data: unknown, limit: number, now = Date.now()): void {
  const store = storage()
  if (!store) return
  let raw: string
  try {
    raw = JSON.stringify({ t: now, d: data })
  } catch {
    return
  }
  if (raw.length > MAX_CHARS) return

  const keys = [key, ...readIndex(store, kind).filter((k) => k !== key)]
  for (const dropped of keys.splice(Math.max(1, limit))) store.removeItem(itemKey(kind, dropped))

  // When storage is full, give up this kind's oldest copies one at a time.
  for (;;) {
    try {
      store.setItem(itemKey(kind, key), raw)
      store.setItem(indexKey(kind), JSON.stringify(keys))
      return
    } catch {
      const oldest = keys.length > 1 ? keys.pop() : undefined
      if (!oldest) {
        store.removeItem(itemKey(kind, key))
        return
      }
      store.removeItem(itemKey(kind, oldest))
    }
  }
}

/** Remove copies saved by other versions of the app. */
export function pruneSaved(): void {
  const store = storage()
  if (!store) return
  try {
    const stale: string[] = []
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (key?.startsWith(ROOT) && !key.startsWith(PREFIX)) stale.push(key)
    }
    for (const key of stale) store.removeItem(key)
  } catch {
    /* storage unavailable */
  }
}
