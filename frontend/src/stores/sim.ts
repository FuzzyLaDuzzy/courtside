import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/api'
import type { Overrides, Winner } from '@/sim/season'
import { createEntryCache } from './entryCache'

/** Inputs for the simulations, plus the "what if" results you've picked. */
export const useSimStore = defineStore('sim', () => {
  const seasonCache = createEntryCache((_key, { fresh }) => api.seasonSim({ fresh }), { kind: 'odds', limit: 1 })
  const season = computed(() => seasonCache.get('current'))
  const loadSeason = ({ fresh = false } = {}) => seasonCache.load('current', { fresh })

  /** Replaced (not mutated) on every change, so watchers stay cheap. */
  const overrides = ref<Overrides>({})
  const overrideCount = computed(() => Object.keys(overrides.value).length)

  function setWinner(gameId: string, winner: Winner | null) {
    const next = { ...overrides.value }
    if (winner) next[gameId] = winner
    else delete next[gameId]
    overrides.value = next
  }

  function setWinners(entries: [gameId: string, winner: Winner | null][]) {
    const next = { ...overrides.value }
    for (const [gameId, winner] of entries) {
      if (winner) next[gameId] = winner
      else delete next[gameId]
    }
    overrides.value = next
  }

  function clearOverrides() {
    overrides.value = {}
  }

  // Saved by the fetch itself, for the whole season (src/espn/index.ts).
  const backtestCache = createEntryCache((_key, { fresh }) => api.backtest({ fresh }))
  const backtest = computed(() => backtestCache.get('last'))
  const loadBacktest = ({ fresh = false } = {}) => backtestCache.load('last', { fresh })

  const matchupCache = createEntryCache(
    (key, { fresh }) => {
      const [away = '', home = ''] = key.split('-')
      return api.matchup(away, home, { fresh })
    },
    { kind: 'matchup', limit: 4 },
  )
  const matchupKey = (away: string, home: string) => `${away}-${home}`

  return {
    seasonEntries: seasonCache.entries,
    season,
    loadSeason,
    overrides,
    overrideCount,
    setWinner,
    setWinners,
    clearOverrides,
    backtestEntries: backtestCache.entries,
    backtest,
    loadBacktest,
    matchupEntries: matchupCache.entries,
    matchup: (away: string, home: string) => matchupCache.get(matchupKey(away, home)),
    loadMatchup: (away: string, home: string, options?: { fresh?: boolean }) =>
      matchupCache.load(matchupKey(away, home), options),
  }
})
