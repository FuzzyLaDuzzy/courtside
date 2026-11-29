import { onBeforeUnmount, onMounted, type Ref, watch } from 'vue'

/**
 * Call `task` every `interval` ms while the page is visible. A null interval
 * pauses polling. Returning to the tab triggers an immediate refresh.
 */
export function usePolling(task: () => Promise<unknown> | unknown, interval: Readonly<Ref<number | null>>) {
  let timer: ReturnType<typeof setTimeout> | undefined

  const clear = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  const schedule = () => {
    clear()
    const ms = interval.value
    if (!ms || document.visibilityState !== 'visible') return
    timer = setTimeout(async () => {
      try {
        await task()
      } finally {
        schedule()
      }
    }, ms)
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible' && interval.value) void task()
    schedule()
  }

  watch(interval, schedule)
  onMounted(() => {
    schedule()
    document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    clear()
    document.removeEventListener('visibilitychange', onVisibility)
  })
}
