import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'

interface Options {
  /** Pull distance (px, after resistance) that triggers a refresh. */
  threshold?: number
  max?: number
}

/** Touch pull-to-refresh on the window scroll container. No-op on mouse/desktop. */
export function usePullToRefresh(onRefresh: () => Promise<unknown>, { threshold = 72, max = 120 }: Options = {}) {
  const distance = ref(0)
  const refreshing = ref(false)
  let startY: number | null = null
  let pulling = false

  const onStart = (event: TouchEvent) => {
    if (refreshing.value || window.scrollY > 0 || event.touches.length !== 1) return
    startY = event.touches[0]!.clientY
    pulling = false
  }

  const onMove = (event: TouchEvent) => {
    if (startY === null) return
    const dy = event.touches[0]!.clientY - startY
    if (dy <= 0 || window.scrollY > 0) {
      distance.value = 0
      if (window.scrollY > 0) startY = null
      return
    }
    pulling = true
    distance.value = Math.min(max, dy * 0.5)
    if (event.cancelable && dy > 6) event.preventDefault()
  }

  const onEnd = async () => {
    if (startY === null) return
    startY = null
    if (!pulling || distance.value < threshold) {
      distance.value = 0
      return
    }
    refreshing.value = true
    distance.value = threshold * 0.8
    try {
      await onRefresh()
    } finally {
      refreshing.value = false
      distance.value = 0
    }
  }

  // Listening only while the page is on screen (a kept-alive page is built but hidden).
  let listening = false
  const listen = () => {
    if (listening) return
    listening = true
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
  }
  const stop = () => {
    if (!listening) return
    listening = false
    window.removeEventListener('touchstart', onStart)
    window.removeEventListener('touchmove', onMove)
    window.removeEventListener('touchend', onEnd)
    window.removeEventListener('touchcancel', onEnd)
  }
  onMounted(listen)
  onActivated(listen)
  onDeactivated(stop)
  onBeforeUnmount(stop)

  const progress = computed(() => Math.min(1, distance.value / threshold))
  return { distance, refreshing, progress, threshold }
}
