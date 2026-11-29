import { defineStore } from 'pinia'
import { computed } from 'vue'
import { api } from '@/api'
import { createEntryCache } from './entryCache'

/** League-wide data that every screen can share: the team list and standings. */
export const useLeagueStore = defineStore('league', () => {
  const teamsCache = createEntryCache((_key, { fresh }) => api.teams({ fresh }))
  const standingsCache = createEntryCache((_key, { fresh }) => api.standings({ fresh }))

  const teams = computed(() => teamsCache.get('all'))
  const standings = computed(() => standingsCache.get('current'))

  function loadTeams({ fresh = false } = {}) {
    if (!fresh && teams.value.data) return Promise.resolve()
    return teamsCache.load('all', { fresh })
  }

  function loadStandings({ fresh = false } = {}) {
    return standingsCache.load('current', { fresh })
  }

  return {
    teamsEntries: teamsCache.entries,
    standingsEntries: standingsCache.entries,
    teams,
    standings,
    loadTeams,
    loadStandings,
  }
})
