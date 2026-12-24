import { computed, ref } from 'vue'

/** Chrome/Edge's install prompt event (not in the DOM typings). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)
const installed = ref(false)
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)

/** Inside the Android app. */
export const isNativeShell = () => typeof window !== 'undefined' && 'Capacitor' in window

/** Opened from the home screen (or as an installed app), not in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true
}

/** iPhone/iPad Safari has no install prompt; people use Share → Add to Home Screen. */
export function isIos(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints): boolean {
  return /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)
}

/** Call once at startup: registers the service worker and listens for install/online events. */
export async function setupPwa(): Promise<void> {
  installed.value = isStandalone() || isNativeShell()

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt.value = event as BeforeInstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    deferredPrompt.value = null
  })
  window.addEventListener('online', () => (online.value = true))
  window.addEventListener('offline', () => (online.value = false))

  // The Android app ships its files inside the APK; it needs no service worker.
  if (import.meta.env.PROD && !isNativeShell() && 'serviceWorker' in navigator) {
    const { registerSW } = await import('virtual:pwa-register')
    registerSW({ immediate: true })
  }
}

export function usePwa() {
  const iosHelp = ref(false)
  const canInstall = computed(() => !installed.value && (deferredPrompt.value !== null || isIos()))

  async function install() {
    const prompt = deferredPrompt.value
    if (prompt) {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') installed.value = true
      deferredPrompt.value = null
    } else if (isIos()) {
      iosHelp.value = true
    }
  }

  return { canInstall, install, iosHelp, online: computed(() => online.value) }
}
