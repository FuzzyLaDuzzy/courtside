// Shows game alerts and opens the game when one is tapped. Firebase registers this file under a scope
// of its own, next to the service worker that keeps the app working offline (sw.js).
//
// The message is Firebase's: { notification: { title, body, tag }, data: { game } }, as sent by
// backend/app/alerts/firebase.py. Reading it here saves loading Firebase's own code in the worker.

// Apple takes the permission back from a site that gets a message and shows nothing.
const mustShow = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrom(e|ium)\//.test(self.navigator.userAgent)

const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

async function show(data) {
  let message
  try {
    message = data.json()
  } catch {
    return
  }
  const { title, body, tag } = message?.notification ?? {}
  if (!title) return
  // The app is on screen: it shows the score itself.
  if (!mustShow && (await windows()).some((client) => client.visibilityState === 'visible')) return
  await self.registration.showNotification(title, {
    body,
    tag,
    renotify: Boolean(tag), // it replaces the game's last alert, and still makes a sound
    icon: '/pwa-192x192.png',
    badge: '/badge-96x96.png',
    data: { game: message.data?.game },
  })
}

async function open(game) {
  const path = /^\d{1,12}$/.test(game) ? `/game/${game}` : '/'
  const client = (await windows()).find((client) => client.url === self.location.origin + path)
  await (client ? client.focus() : self.clients.openWindow(path))
}

self.addEventListener('push', (event) => event.waitUntil(show(event.data)))
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(open(event.notification.data?.game))
})
