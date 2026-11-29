import { onBeforeUnmount, type Ref, ref, watch } from 'vue'
import { api, type PlayerHit } from '@/api'

/** Same normalisation as the API's cache key: lowercase, single spaces. */
export function searchKey(raw: string): string {
  return raw.toLowerCase().split(/\s+/).filter(Boolean).join(' ')
}

/**
 * Player search as you type: debounced, cancels stale requests, remembers
 * earlier answers (so backspacing is instant) and keeps the previous results
 * on screen while the next ones load.
 */
export function usePlayerSearch(query: Readonly<Ref<string>>, { delay = 160, minLength = 2 } = {}) {
  const players = ref<PlayerHit[]>([])
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  /** The query the current `players` belong to. */
  const resultsFor = ref('')
  const memo = new Map<string, PlayerHit[]>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined

  function show(key: string, hits: PlayerHit[]) {
    players.value = hits
    resultsFor.value = key
    status.value = 'ready'
  }

  watch(
    query,
    (raw) => {
      const key = searchKey(raw)
      clearTimeout(timer)
      controller?.abort()

      if (key.length < minLength) {
        players.value = []
        resultsFor.value = ''
        status.value = 'idle'
        return
      }
      const known = memo.get(key)
      if (known) return show(key, known)

      status.value = 'loading'
      timer = setTimeout(async () => {
        const request = new AbortController()
        controller = request
        try {
          const result = await api.search(key, { signal: request.signal })
          memo.set(key, result.players)
          if (searchKey(query.value) === key) show(key, result.players)
        } catch {
          if (!request.signal.aborted) status.value = 'error'
        }
      }, delay)
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    clearTimeout(timer)
    controller?.abort()
  })

  return { players, status, resultsFor }
}
