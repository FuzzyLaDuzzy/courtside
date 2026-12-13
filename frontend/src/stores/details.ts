import { defineStore } from 'pinia'
import { api } from '@/api'
import { createEntryCache } from './entryCache'

export const useGameStore = defineStore('games', () => {
  const cache = createEntryCache((id, { fresh }) => api.game(id, { fresh }), { kind: 'game', limit: 8 })
  return { entries: cache.entries, get: cache.get, load: cache.load }
})

export const usePlayerStore = defineStore('players', () => {
  const cache = createEntryCache((id, { fresh }) => api.player(id, { fresh }), { kind: 'player', limit: 8 })
  return { entries: cache.entries, get: cache.get, load: cache.load }
})

export const useTeamStore = defineStore('teams', () => {
  const cache = createEntryCache((id, { fresh }) => api.team(id, { fresh }), { kind: 'team', limit: 8 })
  return { entries: cache.entries, get: cache.get, load: cache.load }
})

export const useTeamScheduleStore = defineStore('teamSchedules', () => {
  const cache = createEntryCache((id, { fresh }) => api.teamSchedule(id, { fresh }), { kind: 'teamSchedule', limit: 4 })
  return { entries: cache.entries, get: cache.get, load: cache.load }
})
