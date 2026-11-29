import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/api'
import { createEntryCache } from './entryCache'

export type { Entry as DayEntry, LoadStatus } from './entryCache'

export const useScoreboardStore = defineStore('scoreboard', () => {
  const days = createEntryCache((date, { fresh }) => api.scoreboard(date, { fresh }))
  const gameDays = ref<ReadonlySet<string> | null>(null)

  async function loadCalendar(): Promise<void> {
    if (gameDays.value) return
    try {
      gameDays.value = new Set((await api.calendar()).dates)
    } catch {
      // Optional enhancement: the date strip works without it.
    }
  }

  return { days: days.entries, get: days.get, load: days.load, gameDays, loadCalendar }
})
