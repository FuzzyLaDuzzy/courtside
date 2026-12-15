// The cases of backend/tests/test_backtest.py (its endpoint test is the api's), and erf against Python's.
import { expect, it } from 'vitest'
import type { SeasonGame, TeamRef } from '@/api/types'
import { espnFixture } from '@/test/espn'
import { makeTeam } from '@/test/factories'
import { checkpointDates, erf, normalCdf, outcome, scoreGames, WarmRatings } from './backtest'
import { toDatetime } from './parse'
import { fitRatings } from './season'
import { mapSeasonGames } from './sim'

const START = Date.parse('2025-10-22T23:00:00Z')
const DAY_MS = 86_400_000

function game(n: number, home: string, away: string, homeScore: number, awayScore: number, day: number): SeasonGame {
  return { id: String(n), date: toDatetime(new Date(START + day * DAY_MS).toISOString()), home, away, state: 'post', homeScore, awayScore }
}

const ref = (id: string): TeamRef => makeTeam({ id, abbreviation: id, name: id, displayName: id })

it("matches Python's erf", () => {
  const pairs = [
    [-0.3, -0.3286267594591274],
    [0.1, 0.1124629160182849],
    [0.5, 0.5204998778130465],
    [0.84375, 0.7672256612323417],
    [1, 0.8427007929497149],
    [1.25, 0.9229001282564582],
    [2, 0.9953222650189527],
    [2.857142857142857, 0.9999466876886117],
    [4, 0.9999999845827421],
    [6, 1],
  ]
  for (const [x, py] of pairs) expect(Math.abs(erf(x!) - py!)).toBeLessThanOrEqual(1e-15 * Math.abs(py!))
  expect(erf(0)).toBe(0)
})

it('gives the normal distribution', () => {
  expect(normalCdf(0)).toBeCloseTo(0.5)
  expect(Math.abs(normalCdf(1.96) - 0.975)).toBeLessThanOrEqual(1e-3)
})

it('warm-started ratings match a full fit', () => {
  const games = mapSeasonGames(espnFixture('scoreboard_season_2026'), [2], 2026)
  const teams = [...new Set(games.flatMap((g) => [g.home, g.away]))].sort()
  const index = new Map(teams.map((t, i) => [t, i]))
  const model = new WarmRatings(teams.length, teams.map(() => 0))
  const played = games.filter((g) => g.state === 'post').sort((a, b) => Date.parse(a.date!) - Date.parse(b.date!))
  played.forEach((g, i) => {
    model.add(index.get(g.home)!, index.get(g.away)!, g.homeScore! - g.awayScore!)
    if (i % 40 === 39) model.refit(12) // a little at a time, as the replay does
  })
  model.refit(12)
  const full = fitRatings(played, teams)
  for (const team of teams) expect(Math.abs(model.rating(index.get(team)!) - full.rating.get(team)!)).toBeLessThanOrEqual(0.1)
})

it('predicts each game from earlier games only', () => {
  // "A" crushes "B" every day. Day 0 can only use the priors (none here): a home-court lean.
  const games = Array.from({ length: 20 }, (_, k) => {
    const i = k + 1
    const [home, away] = i % 2 ? ['A', 'B'] : ['B', 'A']
    return game(i, home!, away!, home === 'A' ? 130 : 90, home === 'A' ? 90 : 130, i)
  })
  const result = scoreGames(games, ['A', 'B'], new Map(), new Map([['A', ref('A')], ['B', ref('B')]]))
  expect(result.games).toBe(20)
  expect(result.accuracy).toBeGreaterThanOrEqual(0.9) // wrong only before the model has seen anything
  expect(result.brier).toBeGreaterThan(0)
  expect(result.brier).toBeLessThan(0.25)
  expect(result.homeAccuracy).toBeCloseTo(0.5)
  expect(result.calibration.reduce((sum, b) => sum + b.games, 0)).toBe(20)
  expect(result.upsets[0]!.favorite.id).toBe('B') // the first game: home-court favourite lost
})

it('finds the champion and the finalists', () => {
  const regular = [game(1, 'A', 'B', 100, 90, 0), game(2, 'B', 'A', 100, 90, 1)]
  const finals = [
    ...Array.from({ length: 16 }, (_, i) => game(10 + i, 'A', 'C', 100, 90, 200 + i)),
    ...Array.from({ length: 12 }, (_, i) => game(40 + i, 'C', 'D', 100, 90, 150 + i)),
  ]
  const result = outcome(regular, finals)
  expect(result.champion).toBe('A')
  expect(result.finalists).toEqual(['A', 'C'])
  expect(new Set(result.playoffs)).toEqual(new Set(['A', 'C', 'D']))
  expect(result.wins).toEqual({ A: 1, B: 1 })
})

it('dates the checkpoints', () => {
  expect(checkpointDates(2026)).toEqual([
    ['20251201', 'Dec 1'],
    ['20260101', 'Jan 1'],
    ['20260201', 'Feb 1'],
    ['20260301', 'Mar 1'],
  ])
})

it('filters the playoffs and the season', () => {
  const raw = espnFixture('scoreboard_season_2026')
  expect(mapSeasonGames(raw, [3], 2026)).toHaveLength(85)
  expect(mapSeasonGames(raw, [2], 2027)).toEqual([])
})
