/** Guess the player: a mystery player a day, worked out on the device and the same for everyone. */
import type { GuessPlayer } from '@/api/types'
import { mulberry32 } from '@/sim/random'
import { formatDay, isDay, shiftDay } from './dates'
import { normalize } from './search'

export const GUESSES = 8
/** The answer is one of this many players, those with the most minutes this season. */
export const CANDIDATES = 150
/** An answer doesn't come back for this many days. */
const REST_DAYS = 30

/**
 * The day's player, from the league's players (most minutes first). Everyone draws a number from the date
 * and their id, and the lowest wins: a list that changes during the day hardly ever changes the answer.
 */
export function answerFor(day: string, players: GuessPlayer[]): GuessPlayer | null {
  const candidates = players.slice(0, CANDIDATES)
  // Half of a short list at most: with everyone else resting, days counted from different starts never agree.
  const rest = Math.min(REST_DAYS, Math.floor(candidates.length / 2))
  const answers: (GuessPlayer | null)[] = []
  // Some days more than the rest itself, so that days counted from different starts agree.
  for (let back = 2 * REST_DAYS; back >= 0; back--) {
    const date = Math.imul(Number(shiftDay(day, -back)), 0x9e3779b1)
    const resting = new Set(answers.slice(Math.max(0, answers.length - rest)))
    let answer: GuessPlayer | null = null
    let lowest = Infinity
    for (const player of candidates) {
      const draw = mulberry32(date ^ Number(player.id))()
      if (draw < lowest && !resting.has(player)) [answer, lowest] = [player, draw]
    }
    answers.push(answer)
  }
  return answers.at(-1)!
}

export interface Hint {
  key: 'team' | 'position' | 'height' | 'age'
  value: string
  match: 'right' | 'close' | 'wrong'
  /** Which way the answer is. */
  way: 'up' | 'down' | null
  /** All of it in words. */
  label: string
}

/** How close a number still counts as close: inches, and years. */
const CLOSE = 2

/** What a guess says about the answer. */
export function hints(guess: GuessPlayer, answer: GuessPlayer): Hint[] {
  const number = (key: 'height' | 'age', value: string, higher: string, lower: string): Hint => {
    const gap = answer[key] - guess[key]
    const match = gap === 0 ? 'right' : Math.abs(gap) <= CLOSE ? 'close' : 'wrong'
    const name = key === 'height' ? 'Height' : 'Age'
    return {
      key,
      value,
      match,
      way: gap === 0 ? null : gap > 0 ? 'up' : 'down',
      label: `${name} ${value}: ${match}${gap === 0 ? '' : `, the player is ${gap > 0 ? higher : lower}`}`,
    }
  }
  const sameTeam = guess.team.id === answer.team.id
  const sameConference = guess.conference === answer.conference
  const samePosition = guess.position === answer.position
  return [
    {
      key: 'team',
      value: guess.team.abbreviation,
      match: sameTeam ? 'right' : sameConference ? 'close' : 'wrong',
      way: null,
      label: `Team ${guess.team.abbreviation}: ${sameTeam ? 'right' : sameConference ? 'wrong, but the same conference' : 'wrong, and the other conference'}`,
    },
    { key: 'position', value: guess.position, match: samePosition ? 'right' : 'wrong', way: null, label: `Position ${guess.position}: ${samePosition ? 'right' : 'wrong'}` },
    number('height', `${Math.floor(guess.height / 12)}'${guess.height % 12}"`, 'taller', 'shorter'),
    number('age', String(guess.age), 'older', 'younger'),
  ]
}

/** A day's game: player ids. */
export interface Guesses {
  answer: string
  guesses: string[]
}
/** By day, YYYYMMDD. */
export type GuessGames = Record<string, Guesses>

/** Read saved games, tolerating anything (hand edits, garbage). */
export function parseGuesses(text: string | null): GuessGames {
  let data: unknown
  try {
    data = JSON.parse(text ?? '{}')
  } catch {
    return {}
  }
  const games: GuessGames = {}
  for (const [day, raw] of Object.entries(data ?? {}) as [string, Partial<Guesses> | null][]) {
    if (!isDay(day) || typeof raw?.answer !== 'string' || !Array.isArray(raw.guesses)) continue
    games[day] = { answer: raw.answer, guesses: raw.guesses.filter((id) => typeof id === 'string') }
  }
  return games
}

const isWon = (game: Guesses | undefined) => !!game && game.guesses.includes(game.answer)
export const isOver = (game: Guesses | undefined) => isWon(game) || (game?.guesses.length ?? 0) >= GUESSES

/** Finished games, those won, and the days won in a row up to now. */
export function guessRecord(games: GuessGames, today: string): { played: number; won: number; streak: number } {
  const over = Object.values(games).filter(isOver)
  let streak = 0
  // Today's only counts once it's over.
  for (let day = isOver(games[today]) ? today : shiftDay(today, -1); isWon(games[day]); day = shiftDay(day, -1)) streak++
  return { played: over.length, won: over.filter(isWon).length, streak }
}

const SQUARES = { right: '🟩', close: '🟨', wrong: '⬛' }

/** The result to send to someone: the squares, without the name. Four green ones aren't always a win: two teammates can share all four. */
export function shareText(day: string, rows: Hint[][], won: boolean, url: string): string {
  return [
    `Courtside: guess the player, ${formatDay(day, { month: 'short', day: 'numeric' }, 'en-US')}`,
    `${won ? rows.length : 'X'}/${GUESSES}`,
    ...rows.map((row) => row.map((hint) => SQUARES[hint.match]).join('')),
    url,
  ].join('\n')
}

/** Players with every word typed starting one of their names: "sh gil" is Shai Gilgeous-Alexander. */
export function findPlayers(players: GuessPlayer[], query: string, limit = 6): GuessPlayer[] {
  const typed = normalize(query).split(' ').filter(Boolean)
  if (!typed.length) return []
  return players
    .filter(({ name }) => {
      const words = normalize(name).split(' ')
      return typed.every((start) => words.some((word) => word.startsWith(start)))
    })
    .slice(0, limit)
}
