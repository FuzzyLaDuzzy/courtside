import { defineStore } from 'pinia'
import { api } from '@/api'
import { createEntryCache } from './entryCache'

/** Past seasons: a player's career by season, and a team's roster in any season. */
export const useHistoryStore = defineStore('history', () => {
  const careers = createEntryCache((id, { fresh }) => api.playerSeasons(id, { fresh }), { kind: 'career', limit: 8 })
  const teamSeasons = createEntryCache(
    (key, { fresh }) => {
      const [teamId = '', season = '0'] = key.split(':')
      return api.teamSeason(teamId, Number(season), { fresh })
    },
    { kind: 'teamSeason', limit: 8 },
  )
  const seasonKey = (teamId: string, season: number) => `${teamId}:${season}`

  return {
    careerEntries: careers.entries,
    career: careers.get,
    loadCareer: careers.load,
    teamSeasonEntries: teamSeasons.entries,
    teamSeason: (teamId: string, season: number) => teamSeasons.get(seasonKey(teamId, season)),
    loadTeamSeason: (teamId: string, season: number) => teamSeasons.load(seasonKey(teamId, season)),
  }
})
