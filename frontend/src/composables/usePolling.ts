import { onActivated, onBeforeUnmount, onDeactivated, onMounted, type Ref, watch } from 'vue'

/**
 * Call `task` every `interval` ms while the page is visible. A null interval
 * pauses polling. Returning to the browser tab triggers an immediate refresh. A
 * kept-alive page (App.vue) stops polling while it's hidden and resumes when shown.
 */
export function usePolling(task: () => Promise<unknown> | unknown, interval: Readonly<Ref<number | null>>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = true

  const clear = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  const schedule = () => {
    clear()
    const ms = interval.value
    if (!ms || !active || document.visibilityState !== 'visible') return
    timer = setTimeout(async () => {
      try {
        await task()
      } finally {
        schedule()
      }
    }, ms)
  }

  const onVisibility = () => {
    if (active && document.visibilityState === 'visible' && interval.value) void task()
    schedule()
  }

  // Shown again: resume (the page refreshes itself once it has slid in, see useOnReturn).
  onActivated(() => {
    active = true
    schedule()
  })
  onDeactivated(() => {
    active = false
    clear()
  })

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
