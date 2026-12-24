import type { FirebaseWeb } from '@/api/types'
import { isIos, isNativeShell, isStandalone } from '@/pwa'

/** Alerts on this device: the same three questions for browsers and the Android app. */

/** The person said no to notifications (or the browser does so for them). */
export class PushRefused extends Error {}

/** Builds without google-services.json can't receive alerts: Firebase would crash the app. */
const android = () => isNativeShell() && import.meta.env.VITE_ANDROID_PUSH === 'true'

/** 'install': on an iPhone, once Courtside is on the home screen. */
export function pushSupport(): 'yes' | 'install' | 'no' {
  if (isNativeShell()) return android() ? 'yes' : 'no'
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'yes'
  return isIos() && !isStandalone() ? 'install' : 'no'
}

/** Whether alerts can be shown, without asking the person anything. */
export async function pushAllowed(): Promise<boolean> {
  if (android()) return (await import('./android')).allowed()
  return 'Notification' in window && Notification.permission === 'granted'
}

/** A tapped alert opens its game. In browsers the alerts' worker does it. */
export async function openTappedAlerts(open: (game: string) => void): Promise<void> {
  if (android()) await (await import('./android')).onAlertTapped(open)
}

/** This device's name at Firebase. Asks for permission when it hasn't been given yet. */
export async function deviceId(web: FirebaseWeb | null): Promise<string> {
  if (android()) return (await import('./android')).register()
  // Before anything slow: Safari only accepts the question right after a tap.
  if ((await Notification.requestPermission()) !== 'granted') throw new PushRefused()
  if (!web) throw new Error('This server has no Firebase settings for browsers')
  return (await import('./web')).register(web)
}
