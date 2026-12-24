import { PushNotifications } from '@capacitor/push-notifications'
import { PushRefused } from './index'

export async function allowed(): Promise<boolean> {
  return (await PushNotifications.checkPermissions()).receive === 'granted'
}

/** Sign the app up with Firebase. Android keeps the token; asking again gives the current one. */
export async function register(): Promise<string> {
  if ((await PushNotifications.requestPermissions()).receive !== 'granted') throw new PushRefused()
  // The name shown in Android's settings; importance 4 also shows the alert over other apps.
  await PushNotifications.createChannel({ id: 'games', name: 'Game alerts', importance: 4 })
  let done = () => {}
  let failed = (_: Error) => {}
  let token = ''
  const answer = new Promise<void>((resolve, reject) => ((done = resolve), (failed = reject)))
  const listeners = await Promise.all([
    PushNotifications.addListener('registration', ({ value }) => ((token = value), done())),
    PushNotifications.addListener('registrationError', ({ error }) => failed(new Error(error))),
  ])
  try {
    await PushNotifications.register()
    await answer
    return token
  } finally {
    await Promise.all(listeners.map((listener) => listener.remove()))
  }
}

/** Android keeps a tap that opened the app until someone listens. */
export async function onAlertTapped(open: (game: string) => void): Promise<void> {
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const game = String(notification.data?.game)
    if (/^\d{1,12}$/.test(game)) open(game)
  })
}
