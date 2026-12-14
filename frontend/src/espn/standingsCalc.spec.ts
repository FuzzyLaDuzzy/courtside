// The standings maths cases of backend/tests/test_teams.py (standings_calc.py).
import { expect, it } from 'vitest'
import type { StandingsEntry } from '@/api/types'
import { gamesBehind, rank, winPct } from './standingsCalc'

function entry(abbr: string, wins: number, losses: number, seed: number | null = null): StandingsEntry {
  const team = { id: abbr, abbreviation: abbr, name: abbr, displayName: abbr, location: null, color: null, altColor: null, logo: null, logoDark: null }
  return {
    team,
    seed,
    wins,
    losses,
    winPct: null,
    gamesBehind: null,
    streak: null,
    home: null,
    road: null,
    lastTen: null,
    pointsFor: null,
    pointsAgainst: null,
    differential: null,
    clincher: null,
  }
}

it('win percentage, to three places', () => {
  expect(winPct(16, 4)).toBe(0.8)
  expect(winPct(2, 1)).toBe(0.667)
  expect(winPct(0, 0)).toBeNull()
})

it.each([
  [16, 4, 16, 4, 0],
  [15, 4, 16, 4, 0.5],
  [12, 6, 16, 4, 3],
  [2, 18, 16, 4, 14],
])('%d-%d is behind %d-%d by %d games', (wins, losses, leaderWins, leaderLosses, expected) => {
  expect(gamesBehind(wins, losses, leaderWins, leaderLosses)).toBe(expected)
})

it('ranks by record when not every team has a seed', () => {
  const ranked = rank([entry('B', 10, 10), entry('A', 15, 5), entry('C', 15, 6)])
  expect(ranked.map((e) => e.team.abbreviation)).toEqual(['A', 'C', 'B'])
  expect(ranked.map((e) => e.gamesBehind)).toEqual([0, 0.5, 5])
})

it('ignores seeds that repeat', () => {
  expect(rank([entry('X', 1, 9, 1), entry('Y', 9, 1, 1)]).map((e) => e.team.abbreviation)).toEqual(['Y', 'X'])
  expect(rank([])).toEqual([])
})
