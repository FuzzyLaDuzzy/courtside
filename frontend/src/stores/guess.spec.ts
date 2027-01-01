import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, type GuessPlayer } from '@/api'
import { GUESSES_KEY, useGuessStore } from './guess'

const DAY = '20270101'
const list = ['11', '22', '33'].map((id) => ({ id, name: `Player ${id}`, team: { id: '1' } }) as GuessPlayer)
const saved = () => JSON.parse(localStorage.getItem(GUESSES_KEY) ?? 'null')

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})
afterEach(() => vi.restoreAllMocks())

it('keeps the answer from the first guess on, and stops when the game is over', async () => {
  vi.spyOn(api, 'guessPlayers').mockResolvedValue(list)
  const store = useGuessStore()
  expect(store.gameOn(DAY)).toBeNull()
  await store.load(DAY)
  const { answer } = store.gameOn(DAY)!
  const [wrong, other] = list.map((p) => p.id).filter((id) => id !== answer) as [string, string]
  expect(saved()).toBeNull()

  store.guess(DAY, wrong)
  store.guess(DAY, wrong) // twice is once
  expect(saved()).toEqual({ [DAY]: { answer, guesses: [wrong] } })
  store.guess(DAY, answer)
  store.guess(DAY, other)
  expect(store.gameOn(DAY)).toEqual({ answer, guesses: [wrong, answer] })
})

it('starts again when a saved game has someone who is not in the list', async () => {
  vi.spyOn(api, 'guessPlayers').mockResolvedValue(list)
  localStorage.setItem(GUESSES_KEY, JSON.stringify({ [DAY]: { answer: '99', guesses: ['11'] } }))
  const store = useGuessStore()
  await store.load(DAY)
  expect(store.gameOn(DAY)!.guesses).toEqual([])
  expect(list.map((p) => p.id)).toContain(store.gameOn(DAY)!.answer)
})

it("asks for a day's list once: later visits use the copy on the device", async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  const ask = vi.spyOn(api, 'guessPlayers').mockResolvedValue(list)
  await useGuessStore().load(DAY)
  vi.runAllTimers() // saved when idle
  vi.useRealTimers()
  setActivePinia(createPinia())
  const store = useGuessStore()
  await store.load(DAY)
  expect(store.get(DAY).data).toEqual(list)
  expect(ask).toHaveBeenCalledTimes(1)
})
