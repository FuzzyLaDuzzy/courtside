import { defineStore } from 'pinia'
import { computed } from 'vue'
import { api } from '@/api'
import { createEntryCache } from './entryCache'

/** League-wide data that every screen can share: the team list and standings. */
export const useLeagueStore = defineStore('league', () => {
  const teamsCache = createEntryCache((_key, { fresh }) => api.teams({ fresh }), { kind: 'teams', limit: 1 })
  const standingsCache = createEntryCache((_key, { fresh }) => api.standings({ fresh }), { kind: 'standings', limit: 1 })
  const leadersCache = createEntryCache((_key, { fresh }) => api.leaders({ fresh }), { kind: 'leaders', limit: 1 })

  const teams = computed(() => teamsCache.get('all'))
  const standings = computed(() => standingsCache.get('current'))
  const leaders = computed(() => leadersCache.get('current'))

  function loadTeams({ fresh = false } = {}) {
    if (!fresh && teams.value.data) return Promise.resolve()
    return teamsCache.load('all', { fresh })
  }

  function loadStandings({ fresh = false } = {}) {
    return standingsCache.load('current', { fresh })
  }

  function loadLeaders({ fresh = false } = {}) {
    return leadersCache.load('current', { fresh })
  }

  return {
    teamsEntries: teamsCache.entries,
    standingsEntries: standingsCache.entries,
    leadersEntries: leadersCache.entries,
    teams,
    standings,
    loadTeams,
    loadStandings,
    leaders,
    loadLeaders,
  }
})
