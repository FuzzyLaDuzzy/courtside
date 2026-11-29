import { readonly, ref } from 'vue'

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
