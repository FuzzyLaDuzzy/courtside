import { defineStore } from 'pinia'
import { shallowRef, watch } from 'vue'
import type { GameSummary, SeasonSimInput } from '@/api/types'
import { canPick, modelChance, parsePicks, type Picks, updatePicks } from '@/lib/picks'
import { storage } from '@/lib/storage'
import type { Winner } from '@/sim/season'

export const PICKS_KEY = 'courtside:picks'

/** Your picks, kept on this device. */
export const usePicksStore = defineStore('picks', () => {
  /** Replaced (not mutated) on every change. */
  const picks = shallowRef<Picks>(parsePicks(storage.get(PICKS_KEY)))
  watch(picks, (value) => storage.set(PICKS_KEY, JSON.stringify(value)), { flush: 'sync' })

  // Another tab or window changed them.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === PICKS_KEY) picks.value = parsePicks(event.newValue)
    })
  }

  /** Pick a side; the same side again takes the pick back. Nothing changes after tip-off. */
  function choose(game: GameSummary, day: string, side: Winner, input: SeasonSimInput | null) {
    if (!canPick(game, Date.now())) return
    const { [game.id]: current, ...others } = picks.value
    picks.value = current?.side === side ? others : { ...others, [game.id]: { day, side, model: modelChance(input, game), winner: null } }
  }

  /** After a look at some games: what the model says, and who won. */
  function update(games: GameSummary[], input: SeasonSimInput | null) {
    picks.value = updatePicks(picks.value, games, input, Date.now())
  }

  return { picks, choose, update }
})
