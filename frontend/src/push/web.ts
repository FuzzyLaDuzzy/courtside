import { initializeApp } from 'firebase/app'
import { getMessaging, type Messaging, onRegistered, register as registerWithFirebase } from 'firebase/messaging'
import type { FirebaseWeb } from '@/api/types'

let messaging: Messaging | undefined
let device = ''

/** Sign this browser up with Firebase, using public/firebase-messaging-sw.js as its worker. */
export async function register({ vapidKey, ...settings }: FirebaseWeb): Promise<string> {
  if (!messaging) {
    messaging = getMessaging(initializeApp(settings))
    onRegistered(messaging, (id) => (device = id)) // called before register() is done
  }
  await registerWithFirebase(messaging, { vapidKey })
  return device
}
