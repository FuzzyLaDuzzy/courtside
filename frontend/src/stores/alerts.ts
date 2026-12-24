import { defineStore } from 'pinia'
import { computed, ref, shallowReactive } from 'vue'
import { type AlertsStatus, api, toApiError } from '@/api'
import { readSaved, writeSaved } from '@/lib/savedData'
import { storage } from '@/lib/storage'
import { deviceId, pushAllowed, PushRefused, pushSupport } from '@/push'
import { isNativeShell } from '@/pwa'

export const ALERTS_KEY = 'courtside:alerts'

/** 'team-13' or 'game-401910169': what a bell is on. */
export type Topic = `team-${string}` | `game-${string}`
export type Toggled = 'on' | 'off' | 'refused' | 'failed'

interface Bells {
  /** This device's name at Firebase when the topics were joined. */
  device: string | null
  topics: string[]
}

function parseBells(text: string | null): Bells {
  try {
    const { device, topics } = JSON.parse(text ?? '') as Record<string, unknown>
    return {
      device: typeof device === 'string' ? device : null,
      topics: Array.isArray(topics) ? topics.filter((t) => typeof t === 'string') : [],
    }
  } catch {
    return { device: null, topics: [] }
  }
}

/** The bells on teams and games. Firebase knows who joined what; this device keeps its own list. */
export const useAlertsStore = defineStore('alerts', () => {
  const status = ref<AlertsStatus | null>(readSaved<AlertsStatus>('alerts', 'status')?.data ?? null)
  const bells = ref(parseBells(storage.get(ALERTS_KEY)))
  const allowed = ref(false)
  const pending = shallowReactive(new Map<Topic, Promise<Toggled>>())

  const support = pushSupport()
  const available = computed(
    () => status.value?.enabled === true && support !== 'no' && (isNativeShell() || status.value.web !== null),
  )

  const isOn = (topic: Topic) => allowed.value && bells.value.topics.includes(topic)
  const isBusy = (topic: Topic) => pending.has(topic)

  function save(next: Bells) {
    bells.value = next
    storage.set(ALERTS_KEY, JSON.stringify(next))
  }

  /**
   * Firebase forgets the topics of a device whose identity changes: join them again. Of the games only
   * the latest, since the older ones are over and the server takes 60 changes a minute from a visitor.
   */
  async function useDevice(device: string) {
    if (device === bells.value.device) return
    const teams = bells.value.topics.filter((topic) => topic.startsWith('team-'))
    const games = bells.value.topics.filter((topic) => topic.startsWith('game-')).slice(-20)
    const topics = [...teams, ...games]
    for (const topic of topics) await api.setAlert({ device, topic, on: true })
    save({ device, topics })
  }

  async function change(topic: Topic): Promise<Toggled> {
    const on = !isOn(topic)
    try {
      const device = await deviceId(status.value?.web ?? null)
      await useDevice(device)
      await api.setAlert({ device, topic, on })
      const others = bells.value.topics.filter((t) => t !== topic)
      save({ device, topics: on ? [...others, topic] : others })
      allowed.value = true
      return on ? 'on' : 'off'
    } catch (error) {
      return error instanceof PushRefused ? 'refused' : 'failed'
    }
  }

  function toggle(topic: Topic): Promise<Toggled> {
    const running = pending.get(topic)
    if (running) return running
    const work = change(topic).finally(() => pending.delete(topic))
    pending.set(topic, work)
    return work
  }

  /** At startup: does this server send alerts, and is this still the device it knows? */
  async function start(): Promise<void> {
    if (support === 'no') return
    if (bells.value.topics.length) allowed.value = await pushAllowed()
    try {
      status.value = await api.alertsStatus()
      writeSaved('alerts', 'status', status.value, 1)
    } catch (error) {
      if (toApiError(error).kind === 'not_found') status.value = null // a server without this feature
    }
    if (!available.value || !allowed.value) return
    // Loads Firebase, which also renews the registration. Failing is fine: the next visit tries again.
    await deviceId(status.value?.web ?? null)
      .then(useDevice)
      .catch(() => {})
  }

  return { support, available, isOn, isBusy, toggle, start }
})
