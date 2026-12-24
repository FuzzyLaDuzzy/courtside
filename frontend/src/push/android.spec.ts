import { beforeEach, describe, expect, it, vi } from 'vitest'
import { allowed, onAlertTapped, register } from './android'
import { PushRefused } from './index'

/** Stands in for Android's side of the plugin. */
const { plugin, listeners } = vi.hoisted(() => {
  const listeners: Record<string, (event: never) => void> = {}
  return {
    listeners,
    plugin: {
      checkPermissions: vi.fn(),
      requestPermissions: vi.fn(),
      createChannel: vi.fn(async () => {}),
      register: vi.fn(),
      addListener: vi.fn(async (name: string, handler: (event: never) => void) => {
        listeners[name] = handler
        return { remove: vi.fn(async () => void delete listeners[name]) }
      }),
    },
  }
})
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: plugin }))

const answer = (name: string, event: unknown) => listeners[name]!(event as never)

describe('alerts in the Android app', () => {
  beforeEach(() => {
    plugin.requestPermissions.mockResolvedValue({ receive: 'granted' })
    plugin.register.mockImplementation(async () => setTimeout(() => answer('registration', { value: 'token-1' })))
  })

  it('knows whether alerts are allowed without asking', async () => {
    plugin.checkPermissions.mockResolvedValue({ receive: 'prompt' })
    expect(await allowed()).toBe(false)
    plugin.checkPermissions.mockResolvedValue({ receive: 'granted' })
    expect(await allowed()).toBe(true)
    expect(plugin.requestPermissions).not.toHaveBeenCalled()
  })

  it('registers with a channel of its own and gives the token back', async () => {
    expect(await register()).toBe('token-1')
    expect(plugin.createChannel).toHaveBeenCalledWith(expect.objectContaining({ id: 'games' }))
    expect(Object.keys(listeners)).toEqual([]) // no listeners left behind
  })

  it('says so when permission is refused or Google fails', async () => {
    plugin.requestPermissions.mockResolvedValueOnce({ receive: 'denied' })
    await expect(register()).rejects.toBeInstanceOf(PushRefused)
    plugin.register.mockImplementation(async () => setTimeout(() => answer('registrationError', { error: 'no Play services' })))
    await expect(register()).rejects.toThrow('no Play services')
    expect(Object.keys(listeners)).toEqual([])
  })

  it('opens the game of a tapped alert, and nothing else', async () => {
    const opened: string[] = []
    await onAlertTapped((game) => opened.push(game))
    answer('pushNotificationActionPerformed', { notification: { data: { game: '401' } } })
    for (const data of [undefined, {}, { game: '../x' }]) answer('pushNotificationActionPerformed', { notification: { data } })
    expect(opened).toEqual(['401'])
  })
})
