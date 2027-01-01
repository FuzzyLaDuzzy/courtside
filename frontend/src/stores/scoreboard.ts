import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/api'
import { readSaved, writeSaved } from '@/lib/savedData'
import { createEntryCache } from './entryCache'

export type { Entry as DayEntry, LoadStatus } from './entryCache'

export const useScoreboardStore = defineStore('scoreboard', () => {
  const days = createEntryCache((date, { fresh }) => api.scoreboard(date, { fresh }), { kind: 'scoreboard', limit: 10 })
  // How exciting each game of a day is (badges on Scores), loaded after the scores themselves.
  const ratings = createEntryCache((date, { fresh }) => api.ratings(date, { fresh }), { kind: 'ratings', limit: 10 })
  const recaps = createEntryCache((date, { fresh }) => api.recap(date, { fresh }), { kind: 'recap', limit: 3 })
  const gameDays = ref<ReadonlySet<string> | null>(null)
  let calendar: Promise<void> | null = null

  function loadCalendar(): Promise<void> {
    if (!gameDays.value) {
      // The copy saved last time marks the date strip at once; the fresh answer replaces it.
      const saved = readSaved<string[]>('calendar', 'season')
      if (saved) gameDays.value = new Set(saved.data)
    }
    calendar ??= api
      .calendar()
      .then(({ dates }) => {
        gameDays.value = new Set(dates)
        writeSaved('calendar', 'season', dates, 1)
      })
      .catch(() => {
        calendar = null // optional enhancement: the date strip works without it; try again next time
      })
    return calendar
  }

  return {
    days: days.entries,
    get: days.get,
    load: days.load,
    ratings: ratings.entries,
    getRatings: ratings.get,
    loadRatings: ratings.load,
    getRecap: recaps.get,
    loadRecap: recaps.load,
    gameDays,
    loadCalendar,
  }
})
