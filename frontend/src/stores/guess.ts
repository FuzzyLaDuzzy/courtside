import { defineStore } from 'pinia'
import { shallowRef, watch } from 'vue'
import { api, type GuessPlayer } from '@/api'
import { answerFor, type Guesses, type GuessGames, isOver, parseGuesses } from '@/lib/guess'
import { readSaved } from '@/lib/savedData'
import { storage } from '@/lib/storage'
import { createEntryCache } from './entryCache'

export const GUESSES_KEY = 'courtside:guesses'

/** "Guess the player", kept on this device. */
export const useGuessStore = defineStore('guess', () => {
  // A day's list stays as it first came: nobody is traded, has a birthday or drops out halfway through a game.
  const lists = createEntryCache(
    async (day, { fresh }) => (!fresh && readSaved<GuessPlayer[]>('guess', day)?.data) || api.guessPlayers({ fresh }),
    { kind: 'guess', limit: 1 },
  )

  /** Replaced (not mutated) on every guess. */
  const games = shallowRef<GuessGames>(parseGuesses(storage.get(GUESSES_KEY)))
  watch(games, (value) => storage.set(GUESSES_KEY, JSON.stringify(value)), { flush: 'sync' })

  // Another tab or window changed them.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === GUESSES_KEY) games.value = parseGuesses(event.newValue)
    })
  }

  /** The day's game once its list is in: the saved one, unless it has someone the list doesn't. */
  function gameOn(day: string): Guesses | null {
    const players = lists.get(day).data
    if (!players) return null
    const saved = games.value[day]
    if (saved && [saved.answer, ...saved.guesses].every((id) => players.some((p) => p.id === id))) return saved
    const answer = answerFor(day, players)
    return answer && { answer: answer.id, guesses: [] }
  }

  function guess(day: string, id: string) {
    const game = gameOn(day)
    if (!game || isOver(game) || game.guesses.includes(id)) return
    games.value = { ...games.value, [day]: { ...game, guesses: [...game.guesses, id] } }
  }

  return { get: lists.get, load: lists.load, games, gameOn, guess }
})
