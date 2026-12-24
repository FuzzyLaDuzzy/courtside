import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api } from '@/api'
import { deviceId, PushRefused, pushAllowed, pushSupport } from '@/push'
import { useMemoryStorage } from '@/testing/memoryStorage'
import { useAlertsStore } from './alerts'

vi.mock('@/push', () => ({
  PushRefused: class PushRefused extends Error {},
  pushSupport: vi.fn(),
  pushAllowed: vi.fn(),
  deviceId: vi.fn(),
}))

const web = { apiKey: 'k', projectId: 'p', messagingSenderId: '1', appId: 'a', vapidKey: 'v' }
const KEY = 'courtside:alerts'
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? 'null')

const setAlert = vi.spyOn(api, 'setAlert')
const alertsStatus = vi.spyOn(api, 'alertsStatus')
const asked = () => setAlert.mock.calls.map(([body]) => `${body.on ? '+' : '-'}${body.topic}@${body.device}`)

async function started() {
  setActivePinia(createPinia())
  const alerts = useAlertsStore()
  await alerts.start()
  return alerts
}

describe('alerts', () => {
  beforeEach(() => {
    useMemoryStorage()
    vi.clearAllMocks()
    setAlert.mockResolvedValue(undefined)
    alertsStatus.mockResolvedValue({ enabled: true, web })
    vi.mocked(pushSupport).mockReturnValue('yes')
    vi.mocked(pushAllowed).mockResolvedValue(true)
    vi.mocked(deviceId).mockResolvedValue('device-1')
  })

  it('turns a bell on and off, and remembers it', async () => {
    const alerts = await started()
    expect(deviceId).not.toHaveBeenCalled() // nobody asked for alerts yet
    expect(await alerts.toggle('team-13')).toBe('on')
    expect(alerts.isOn('team-13')).toBe(true)
    expect(saved()).toEqual({ device: 'device-1', topics: ['team-13'] })

    const again = await started()
    expect(again.isOn('team-13')).toBe(true)
    expect(await again.toggle('team-13')).toBe('off')
    expect(asked()).toEqual(['+team-13@device-1', '-team-13@device-1'])
    expect(saved().topics).toEqual([])
  })

  it('stays off when permission is refused, and as it was when the server fails', async () => {
    const alerts = await started()
    vi.mocked(deviceId).mockRejectedValueOnce(new PushRefused())
    expect(await alerts.toggle('team-13')).toBe('refused')
    expect(alerts.isOn('team-13')).toBe(false)

    setAlert.mockRejectedValueOnce(new ApiError('unavailable', 'x', 503))
    expect(await alerts.toggle('team-13')).toBe('failed')
    expect(alerts.isOn('team-13')).toBe(false)

    await alerts.toggle('team-13')
    setAlert.mockRejectedValueOnce(new ApiError('offline', 'x'))
    expect(await alerts.toggle('team-13')).toBe('failed')
    expect(alerts.isOn('team-13')).toBe(true)
    expect(alerts.isBusy('team-13')).toBe(false)
  })

  it('takes two quick taps as one', async () => {
    const alerts = await started()
    const taps = [alerts.toggle('team-13'), alerts.toggle('team-13')]
    expect(alerts.isBusy('team-13')).toBe(true)
    expect(await Promise.all(taps)).toEqual(['on', 'on'])
    expect(asked()).toEqual(['+team-13@device-1'])
  })

  it('keeps both bells when two are tapped together', async () => {
    const alerts = await started()
    await Promise.all([alerts.toggle('team-13'), alerts.toggle('game-401')])
    expect(saved().topics.sort()).toEqual(['game-401', 'team-13'])
  })

  it('joins its topics again when Firebase gives the device a new identity', async () => {
    localStorage.setItem(KEY, JSON.stringify({ device: 'device-1', topics: ['team-13', 'game-401'] }))
    await started()
    expect(asked()).toEqual([]) // the same device: Firebase remembers

    vi.mocked(deviceId).mockResolvedValue('device-2')
    setAlert.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new ApiError('network', 'x'))
    await started()
    expect(saved().device).toBe('device-1') // half done: tried again next time
    setAlert.mockClear()
    await started()
    expect(asked()).toEqual(['+team-13@device-2', '+game-401@device-2'])
    expect(saved().device).toBe('device-2')
  })

  it('joins every team but only the latest games again: the rest are over', async () => {
    const games = Array.from({ length: 100 }, (_, i) => `game-${i}`)
    localStorage.setItem(KEY, JSON.stringify({ device: 'device-1', topics: ['team-13', ...games, 'team-2'] }))
    vi.mocked(deviceId).mockResolvedValue('device-2')
    await started()
    expect(setAlert.mock.calls.length).toBeLessThan(60) // what the server takes from one visitor in a minute
    expect(saved().topics).toEqual(expect.arrayContaining(['team-13', 'team-2', 'game-99']))
    expect(saved().topics).not.toContain('game-0')
  })

  it('shows bells as off, without asking anything, once permission is taken back', async () => {
    localStorage.setItem(KEY, JSON.stringify({ device: 'device-1', topics: ['team-13'] }))
    vi.mocked(pushAllowed).mockResolvedValue(false)
    const alerts = await started()
    expect(alerts.isOn('team-13')).toBe(false)
    expect(deviceId).not.toHaveBeenCalled()
    vi.mocked(pushAllowed).mockResolvedValue(true)
    expect(await alerts.toggle('team-13')).toBe('on')
    expect(saved().topics).toEqual(['team-13'])
  })

  it('is hidden without alerts on the server, or where they cannot work', async () => {
    expect((await started()).available).toBe(true)
    alertsStatus.mockRejectedValue(new ApiError('network', 'asleep'))
    expect((await started()).available).toBe(true) // what the server said last time
    alertsStatus.mockRejectedValue(new ApiError('not_found', 'x', 404)) // a server without this feature
    expect((await started()).available).toBe(false)
    alertsStatus.mockResolvedValue({ enabled: false, web: null })
    expect((await started()).available).toBe(false)
    alertsStatus.mockResolvedValue({ enabled: true, web })
    vi.mocked(pushSupport).mockReturnValue('no')
    expect((await started()).available).toBe(false)
  })

  it('survives a broken saved list', async () => {
    for (const text of ['nope', '[]', '{"topics":"x"}', '{"device":3,"topics":[1,"team-13"]}']) {
      localStorage.setItem(KEY, text)
      const alerts = await started()
      expect(alerts.isOn('team-1')).toBe(false)
    }
  })
})
