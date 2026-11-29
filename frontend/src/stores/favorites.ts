import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { TeamRef } from '@/api/types'
import {
  type FavoritePlayer,
  type Favorites,
  followedTeamIds,
  parseFavorites,
  serializeFavorites,
  toggleById,
} from '@/lib/favorites'
import { storage } from '@/lib/storage'

export const FAVORITES_KEY = 'courtside:favorites'

export const useFavoritesStore = defineStore('favorites', () => {
  const state = ref<Favorites>(parseFavorites(storage.get(FAVORITES_KEY)))
  /** Last removal, so the UI can offer "Undo". */
  const lastRemoved = ref<{ kind: 'team'; item: TeamRef } | { kind: 'player'; item: FavoritePlayer } | null>(null)

  let writing = false
  watch(
    state,
    (value) => {
      writing = true
      storage.set(FAVORITES_KEY, serializeFavorites(value))
      writing = false
    },
    { deep: true },
  )

  // Keep several open tabs/windows in sync.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === FAVORITES_KEY && !writing) state.value = parseFavorites(event.newValue)
    })
  }

  const teams = computed(() => state.value.teams)
  const players = computed(() => state.value.players)
  const followedTeams = computed(() => followedTeamIds(state.value))
  const count = computed(() => teams.value.length + players.value.length)

  const isTeam = (id: string) => teams.value.some((t) => t.id === id)
  const isPlayer = (id: string) => players.value.some((p) => p.id === id)

  function toggleTeam(team: TeamRef) {
    const removing = isTeam(team.id)
    state.value = { ...state.value, teams: toggleById(state.value.teams, { ...team }) }
    lastRemoved.value = removing ? { kind: 'team', item: team } : null
  }

  function togglePlayer(player: FavoritePlayer) {
    const removing = isPlayer(player.id)
    state.value = { ...state.value, players: toggleById(state.value.players, { ...player }) }
    lastRemoved.value = removing ? { kind: 'player', item: player } : null
  }

  /** Refresh a starred player's snapshot (e.g. after a trade) without changing order. */
  function refreshPlayer(player: FavoritePlayer) {
    if (!isPlayer(player.id)) return
    state.value = { ...state.value, players: state.value.players.map((p) => (p.id === player.id ? { ...player } : p)) }
  }

  function undo() {
    const removed = lastRemoved.value
    if (!removed) return
    if (removed.kind === 'team' && !isTeam(removed.item.id)) toggleTeam(removed.item)
    if (removed.kind === 'player' && !isPlayer(removed.item.id)) togglePlayer(removed.item)
    lastRemoved.value = null
  }

  return {
    teams,
    players,
    followedTeams,
    count,
    lastRemoved,
    isTeam,
    isPlayer,
    toggleTeam,
    togglePlayer,
    refreshPlayer,
    undo,
  }
})
