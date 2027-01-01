import { describe, expect, it } from 'vitest'
import type { GuessPlayer } from '@/api/types'
import { shiftDay } from './dates'
import { answerFor, CANDIDATES, findPlayers, guessRecord, hints, isOver, parseGuesses, shareText } from './guess'

const player = (id: string, over: Partial<Omit<GuessPlayer, 'team'>> & { team?: string } = {}): GuessPlayer => {
  const { team = 'NY', ...rest } = over
  return {
    id,
    name: `Player ${id}`,
    headshot: null,
    conference: 'East',
    position: 'G',
    height: 78,
    age: 27,
    ...rest,
    team: { id: team, abbreviation: team } as GuessPlayer['team'],
  }
}
/** Most minutes first, as the app gets them. */
const league = Array.from({ length: 300 }, (_, i) => player(String(3_000_000 + i * 977)))
const DAY = '20270102'
const month = Array.from({ length: 60 }, (_, i) => shiftDay(DAY, i))

describe("the day's player", () => {
  it('is the same in whatever order the list comes, and changes with the day', () => {
    const top = league.slice(0, CANDIDATES)
    expect(answerFor(DAY, league)).toBe(answerFor(DAY, [...top].reverse()))
    expect(new Set(month.map((day) => answerFor(day, league)!.id)).size).toBeGreaterThan(45)
  })

  it('is always one of those who play the most', () => {
    const known = new Set(league.slice(0, CANDIDATES).map((p) => p.id))
    expect(month.every((day) => known.has(answerFor(day, league)!.id))).toBe(true)
  })

  it("stays when others join or leave the list during the day", () => {
    const changed = [player('1'), player('2'), ...league.filter((_, i) => i % 50 !== 7)]
    const same = month.filter((day) => answerFor(day, league)!.id === answerFor(day, changed)!.id)
    expect(same.length).toBeGreaterThan(50)
  })

  it('was nobody of the last 30 days', () => {
    const answers = month.map((day) => answerFor(day, league)!.id)
    answers.forEach((id, i) => expect(answers.slice(Math.max(0, i - 30), i)).not.toContain(id))
  })

  it('is somebody in a list shorter than the rest, and nobody without one', () => {
    const few = league.slice(0, 4)
    const answers = month.map((day) => answerFor(day, few)!.id)
    expect(answers.every((id, i) => id !== answers[i - 1])).toBe(true)
    expect(answerFor(DAY, few.slice(0, 1))).toBe(few[0])
    expect(answerFor(DAY, [])).toBeNull()
  })
})

describe('hints', () => {
  const answer = player('1', { team: 'NY', conference: 'East', position: 'G', height: 78, age: 27 })
  const read = (over: Parameters<typeof player>[1]) => hints(player('2', over), answer).map((h) => `${h.match}${h.way ? ` ${h.way}` : ''}`)

  it('are all right for the right player', () => {
    expect(hints(answer, answer).every((h) => h.match === 'right' && h.way === null)).toBe(true)
  })

  it('say close for the same conference, 2 inches and 2 years, and which way to go', () => {
    expect(read({ team: 'MIA', position: 'F', height: 80, age: 25 })).toEqual(['close', 'wrong', 'close down', 'close up'])
    expect(read({ team: 'LAL', conference: 'West', height: 75, age: 30 })).toEqual(['wrong', 'right', 'wrong up', 'wrong down'])
  })

  it('read in words, for people who cannot see the colours', () => {
    expect(hints(player('2', { team: 'MIA', height: 81 }), answer).map((h) => h.label)).toEqual([
      'Team MIA: wrong, but the same conference',
      'Position G: right',
      'Height 6\'9": wrong, the player is shorter',
      'Age 27: right',
    ])
    expect(hints(player('2', { height: 77, age: 36 }), answer).slice(2).map((h) => h.label)).toEqual([
      'Height 6\'5": close, the player is taller',
      'Age 36: wrong, the player is younger',
    ])
  })
})

describe('saved guesses', () => {
  const won = (n: number) => ({ answer: 'x', guesses: [...Array.from({ length: n - 1 }, (_, i) => String(i)), 'x'] })
  const lost = { answer: 'x', guesses: ['1', '2', '3', '4', '5', '6', '7', '8'] }

  it('are over with the right name or after eight', () => {
    expect(isOver(won(3))).toBe(true)
    expect(isOver(lost)).toBe(true)
    expect(isOver({ answer: 'x', guesses: ['1'] })).toBe(false)
    expect(isOver(undefined)).toBe(false)
  })

  it('add up to a record: a day still being played counts for nothing yet', () => {
    const games = { 20261228: won(2), 20261229: lost, 20261230: won(4), 20261231: won(8), 20270101: { answer: 'x', guesses: ['1'] } }
    expect(guessRecord(games, '20270101')).toEqual({ played: 4, won: 3, streak: 2 })
    expect(guessRecord({ ...games, 20270101: won(1) }, '20270101')).toEqual({ played: 5, won: 4, streak: 3 })
  })

  it('lose the streak with a missed day', () => {
    expect(guessRecord({ 20261230: won(1) }, '20270101').streak).toBe(0)
    expect(guessRecord({}, '20270101')).toEqual({ played: 0, won: 0, streak: 0 })
  })

  it('survive garbage', () => {
    expect(parseGuesses(null)).toEqual({})
    expect(parseGuesses('nope')).toEqual({})
    expect(parseGuesses('{"20270101":{"answer":"1","guesses":["2","3"]},"20270102":{"answer":5},"x":{"answer":"1","guesses":[]},"20270103":null}')).toEqual({
      20270101: { answer: '1', guesses: ['2', '3'] },
    })
  })
})

it('shares the squares, never the name', () => {
  const answer = player('1', { age: 27 })
  const rows = [player('2', { team: 'LAL', conference: 'West', position: 'C', height: 84, age: 28 }), answer].map((p) => hints(p, answer))
  expect(shareText('20270101', rows, true, 'https://example.com/guess')).toBe(
    'Courtside: guess the player, Jan 1\n2/8\n⬛⬛⬛🟨\n🟩🟩🟩🟩\nhttps://example.com/guess',
  )
  expect(shareText('20270101', Array.from({ length: 8 }, () => rows[1]!), false, 'u')).toContain('\nX/8\n')
})

it('finds players by the start of any of their names, without accents', () => {
  const players = [player('1', { name: 'Luka Dončić' }), player('2', { name: 'Shai Gilgeous-Alexander' }), player('3', { name: 'Nickeil Alexander-Walker' })]
  const found = (query: string) => findPlayers(players, query).map((p) => p.id)
  expect(found('donc')).toEqual(['1'])
  expect(found('alexander')).toEqual(['2', '3'])
  expect(found('sh gil')).toEqual(['2'])
  expect(found('uka')).toEqual([])
  expect(found(' ')).toEqual([])
})
