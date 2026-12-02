import { onBeforeUnmount, type Ref, watch } from 'vue'
import type { Router } from 'vue-router'
import { type BackStep, backStep } from '@/lib/back'
import { prefersReducedMotion } from '@/lib/motion'

/**
 * "Back" across the app: the back arrow on detail pages, and Android's back button and back
 * gesture. The Android app (MainActivity.java) hands every back press to `window.courtsideBack`,
 * passes the gesture's progress so the page can follow the finger, and is told whether back has
 * anywhere to go in the app (when it doesn't, Android plays its own back-to-home animation).
 */

declare global {
  interface Window {
    /** Called by the Android app on back; false means there is nowhere left to go. */
    courtsideBack?: () => boolean
    /** Android back gesture (14+): started from the left or right edge, its progress (0-1), cancelled. */
    courtsideBackStart?: (edge: 'left' | 'right') => void
    courtsideBackProgress?: (progress: number) => void
    courtsideBackCancel?: () => void
    /** Set by Capacitor inside the Android app. */
    Capacitor?: { isNativePlatform?: () => boolean }
  }
}

/** Things open on top of the page (dialogs, sheets), newest last: back closes them first. */
const layers: (() => void)[] = []
const layersChanged = new Set<() => void>()

/** Close `open` on back while it is true (for dialogs and sheets). */
export function useBackLayer(open: Ref<boolean>): void {
  const close = () => void (open.value = false)
  const remove = () => {
    const index = layers.lastIndexOf(close)
    if (index >= 0) layers.splice(index, 1)
  }
  watch(
    open,
    (isOpen) => {
      remove()
      if (isOpen) layers.push(close)
      layersChanged.forEach((notify) => notify())
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    remove()
    layersChanged.forEach((notify) => notify())
  })
}

let goingBack = false

/** Whether the navigation about to happen was started by going back (then forgets it). */
export function takeGoingBack(): boolean {
  const value = goingBack
  goingBack = false
  return value
}

function stepFor(router: Router): BackStep {
  const route = router.currentRoute.value
  return backStep(
    { path: route.path, hasQuery: Object.keys(route.query).length > 0, tab: route.meta.tab },
    Boolean(window.history.state?.back),
  )
}

/** Go back from the current page. Returns false on Scores, where back leaves the app. */
export function goBack(router: Router): boolean {
  const step = stepFor(router)
  if (step.kind === 'exit') return false
  goingBack = true
  if (step.kind === 'history') router.back()
  else void router.replace(step.to)
  return true
}

// ------------------------------------------------------------- back gesture preview

// The page itself is moved (a transform on #main), not a style variable on the document: a
// variable on <html> would make the browser restyle the whole page on every frame of the swipe.
const page = () => document.getElementById('main')
let swiping = false
let direction = 1
let swipeFrame = 0
let settleTimer: ReturnType<typeof setTimeout> | undefined

/** The finger leaves the edge: the page starts to shrink away from it. */
export function startSwipe(edge: 'left' | 'right'): void {
  const main = page()
  if (!main || prefersReducedMotion()) return
  clearTimeout(settleTimer)
  swiping = true
  direction = edge === 'right' ? -1 : 1
  // Shrink around the middle of what's on screen, wherever the page is scrolled.
  main.style.transformOrigin = `50% ${Math.round(window.scrollY + window.innerHeight / 2)}px`
  main.classList.remove('is-settling')
  main.classList.add('is-swiping')
}

export function swipeProgress(progress: number): void {
  if (!swiping) return
  const amount = Math.min(1, Math.max(0, progress))
  cancelAnimationFrame(swipeFrame)
  swipeFrame = requestAnimationFrame(() => {
    const main = page()
    if (main) main.style.transform = `translateX(${(direction * amount * 20).toFixed(1)}px) scale(${(1 - amount * 0.1).toFixed(4)})`
  })
}

/** Let go without going back (or back closed a dialog): the page springs back. */
export function settleSwipe(): void {
  const main = page()
  if (!swiping || !main) return
  cancelAnimationFrame(swipeFrame)
  main.classList.add('is-settling')
  main.style.transform = ''
  settleTimer = setTimeout(endSwipe, 260)
}

/** Back went to another page: drop the effect (the page transition takes over from here). */
export function endSwipe(): void {
  cancelAnimationFrame(swipeFrame)
  clearTimeout(settleTimer)
  if (!swiping) return
  swiping = false
  const main = page()
  if (!main) return
  main.classList.remove('is-swiping', 'is-settling')
  main.style.transform = ''
  main.style.transformOrigin = ''
}

// ---------------------------------------------------------------------- Android

/** Android back: close what's open on top, else go back. */
export function handleBack(router: Router): boolean {
  const close = layers.pop()
  if (close) {
    close()
    settleSwipe()
    return true
  }
  const handled = goBack(router)
  if (!handled) settleSwipe()
  return handled
}

interface BackPlugin {
  setEnabled(options: { enabled: boolean }): Promise<void>
}

/** Tells the Android app whether back has anywhere to go here (see BackPlugin.java). */
function nativeBackSync(router: Router): () => void {
  if (!window.Capacitor?.isNativePlatform?.()) return () => {}
  // Wrapped in an object: a plugin proxy resolved from a promise would be asked for `.then()`.
  const loaded = import('@capacitor/core').then(({ registerPlugin }) => ({ plugin: registerPlugin<BackPlugin>('CourtsideBack') }))
  let sent: boolean | null = null
  return () => {
    const enabled = layers.length > 0 || stepFor(router).kind !== 'exit'
    if (enabled === sent) return
    sent = enabled
    void loaded.then(({ plugin }) => plugin.setEnabled({ enabled })).catch(() => (sent = null))
  }
}

export function installBackHandler(router: Router): void {
  window.courtsideBack = () => handleBack(router)
  window.courtsideBackStart = startSwipe
  window.courtsideBackProgress = swipeProgress
  window.courtsideBackCancel = settleSwipe

  const sync = nativeBackSync(router)
  layersChanged.add(sync)
  router.afterEach(() => {
    endSwipe()
    sync()
  })
  void router.isReady().then(sync)
}
