import { defineStore } from 'pinia'
import { computed } from 'vue'
import { api } from '@/api'
import { createEntryCache } from './entryCache'

/** League-wide data that every screen can share: the team list, standings, leaders and news. */
export const useLeagueStore = defineStore('league', () => {
  const teamsCache = createEntryCache((_key, { fresh }) => api.teams({ fresh }), { kind: 'teams', limit: 1 })
  const standingsCache = createEntryCache((_key, { fresh }) => api.standings({ fresh }), { kind: 'standings', limit: 1 })
  const leadersCache = createEntryCache((_key, { fresh }) => api.leaders({ fresh }), { kind: 'leaders', limit: 1 })
  const newsCache = createEntryCache((_key, { fresh }) => api.news({ fresh }), { kind: 'news', limit: 1 })
  const storyCache = createEntryCache((id, { fresh }) => api.story(id, { fresh }), { kind: 'story', limit: 10 })
  const movesCache = createEntryCache((_key, { fresh }) => api.moves({ fresh }), { kind: 'moves', limit: 1 })

  const teams = computed(() => teamsCache.get('all'))
  const standings = computed(() => standingsCache.get('current'))
  const leaders = computed(() => leadersCache.get('current'))
  const news = computed(() => newsCache.get('latest'))
  const moves = computed(() => movesCache.get('latest'))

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

  function loadNews({ fresh = false } = {}) {
    return newsCache.load('latest', { fresh })
  }

  /** One that isn't in the latest news. */
  function loadStory(id: string, { fresh = false } = {}) {
    return storyCache.load(id, { fresh })
  }

  function loadMoves({ fresh = false } = {}) {
    return movesCache.load('latest', { fresh })
  }

  return {
    teamsEntries: teamsCache.entries,
    standingsEntries: standingsCache.entries,
    leadersEntries: leadersCache.entries,
    newsEntries: newsCache.entries,
    movesEntries: movesCache.entries,
    teams,
    standings,
    loadTeams,
    loadStandings,
    leaders,
    loadLeaders,
    news,
    loadNews,
    story: storyCache.get,
    loadStory,
    moves,
    loadMoves,
  }
})
