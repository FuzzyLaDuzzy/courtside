import { describe, expect, it, vi } from 'vitest'
import source from '../../public/firebase-messaging-sw.js?raw'

type Handler = (event: Record<string, unknown>) => void

/** Runs the real worker file with a browser made of stand-ins. */
function worker({ windows = [] as { url: string; visibilityState?: string; focus?: () => void }[], userAgent = 'Chrome/143 Safari/537' } = {}) {
  const handlers: Record<string, Handler> = {}
  const shown = vi.fn(async (_title: string, _options: NotificationOptions) => {})
  const openWindow = vi.fn(async (_path: string) => {})
  const self = {
    addEventListener: (type: string, handler: Handler) => (handlers[type] = handler),
    registration: { showNotification: shown },
    clients: { matchAll: async () => windows, openWindow },
    navigator: { userAgent },
    location: { origin: 'https://courtside.test' },
  }
  new Function('self', source)(self)
  const fire = async (type: string, event: Record<string, unknown>) => {
    let work: unknown
    handlers[type]!({ ...event, waitUntil: (promise: unknown) => (work = promise) })
    await work
  }
  return {
    shown,
    openWindow,
    push: (body: unknown) => fire('push', { data: body === undefined ? null : { json: () => JSON.parse(body as string) } }),
    click: (data: unknown) => {
      const close = vi.fn()
      return fire('notificationclick', { notification: { data, close } }).then(() => expect(close).toHaveBeenCalled())
    },
  }
}

const message = JSON.stringify({
  notification: { title: 'LAL 112–108 BOS', body: 'Final', tag: 'game-401' },
  data: { game: '401' },
  from: '1234',
})

describe('the alerts worker', () => {
  it('shows an alert, replacing the last one of the same game', async () => {
    const sw = worker()
    await sw.push(message)
    expect(sw.shown).toHaveBeenCalledWith(
      'LAL 112–108 BOS',
      expect.objectContaining({ body: 'Final', tag: 'game-401', renotify: true, data: { game: '401' } }),
    )
  })

  it('stays quiet with the app on screen, except where Apple would take the permission back', async () => {
    const windows = [{ url: 'https://courtside.test/', visibilityState: 'visible' }]
    const chrome = worker({ windows })
    await chrome.push(message)
    expect(chrome.shown).not.toHaveBeenCalled()
    const hidden = worker({ windows: [{ url: 'https://courtside.test/', visibilityState: 'hidden' }] })
    await hidden.push(message)
    expect(hidden.shown).toHaveBeenCalled()
    const safari = worker({ windows, userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605 Version/19.0 Mobile Safari/604' })
    await safari.push(message)
    expect(safari.shown).toHaveBeenCalled()
  })

  it('ignores a message it cannot read', async () => {
    const sw = worker()
    for (const body of [undefined, 'not json', 'null', '{}', '{"notification":{}}']) await sw.push(body)
    expect(sw.shown).not.toHaveBeenCalled()
  })

  it('opens the game, in the window already showing it when there is one', async () => {
    const sw = worker({ windows: [{ url: 'https://courtside.test/standings' }] })
    await sw.click({ game: '401' })
    expect(sw.openWindow).toHaveBeenCalledWith('/game/401')
    const focus = vi.fn()
    const open = worker({ windows: [{ url: 'https://courtside.test/game/401', focus }] })
    await open.click({ game: '401' })
    expect(focus).toHaveBeenCalled()
    expect(open.openWindow).not.toHaveBeenCalled()
  })

  it('never opens an address that is not a game', async () => {
    const sw = worker()
    for (const data of [{ game: '//evil.test' }, { game: '../x' }, {}, null]) await sw.click(data)
    expect(sw.openWindow.mock.calls).toEqual([['/'], ['/'], ['/'], ['/']])
  })
})
