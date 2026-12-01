import { computed, reactive, readonly, ref } from 'vue'

const slow = ref(0)

/** How many requests are currently taking unusually long (e.g. a sleeping free-tier server waking up). */
export const slowRequests = readonly(slow)

/** Count `promise` as slow if it has not settled after `afterMs`. */
export function trackSlow<T>(promise: Promise<T>, afterMs = 5_000): Promise<T> {
  let flagged = false
  const timer = setTimeout(() => {
    flagged = true
    slow.value++
  }, afterMs)
  return promise.finally(() => {
    clearTimeout(timer)
    if (flagged) slow.value--
  })
}

const savedCopies = reactive(new Map<string, number>())

/** When the oldest copy saved on this device that is on show was saved (null when all data is fresh). */
export const oldestSavedCopy = computed(() => (savedCopies.size ? Math.min(...savedCopies.values()) : null))

/** Note that `id` is showing a saved copy from `savedAt`, or (null) that it has fresh data now. */
export function showingSavedCopy(id: string, savedAt: number | null): void {
  if (savedAt === null) savedCopies.delete(id)
  else savedCopies.set(id, savedAt)
}
