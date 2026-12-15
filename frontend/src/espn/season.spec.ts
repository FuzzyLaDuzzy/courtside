// The rating and season-input cases of backend/tests/test_sim.py.
import { expect, it } from 'vitest'
import type { SeasonGame, Standings } from '@/api/types'
import { espnFixture } from '@/test/espn'
import { buildSeasonInput, CARRYOVER, fitRatings, pointMargins, PRIOR_GAMES, priorsFrom, uncertainty } from './season'
import { mapSeasonGames } from './sim'
import { mapDivisions, mapStandings } from './teams'

const NOW = new Date('2026-11-29T00:00:00Z')

function game(id: string, home: string, away: string, homeScore: number | null = null, awayScore: number | null = null): SeasonGame {
  return { id, date: null, home, away, state: homeScore !== null ? 'post' : 'pre', homeScore, awayScore }
}

function standingsOf(raw: unknown): Standings {
  const [season, conferences] = mapStandings(raw)
  return { season, conferences }
}

it('rewards margin and adjusts for opponents', () => {
  const teams = ['A', 'B', 'C']
  const games = [
    game('1', 'A', 'B', 110, 100),
    game('2', 'B', 'A', 100, 104),
    game('3', 'B', 'C', 108, 100),
    game('4', 'C', 'B', 102, 100),
    game('5', 'A', 'C', 120, 100),
    game('6', 'C', 'A', 101, 105),
  ]
  const fitted = fitRatings(games, teams)
  const rating = (t: string) => fitted.rating.get(t)!
  expect(rating('A')).toBeGreaterThan(rating('B'))
  expect(rating('B')).toBeGreaterThan(rating('C'))
  expect(Math.abs(rating('A') + rating('B') + rating('C'))).toBeLessThan(1e-6) // centred on the average team
  expect(Object.fromEntries(fitted.games)).toEqual({ A: 4, B: 4, C: 4 })
  // Four games each: the raw margins are pulled most of the way to average.
  expect((rating('A') * (4 + PRIOR_GAMES)) / 4).toBeGreaterThan(rating('A'))
})

it('rates teams evenly without results', () => {
  const fitted = fitRatings([game('1', 'A', 'B')], ['A', 'B'])
  expect(Object.fromEntries(fitted.rating)).toEqual({ A: 0, B: 0 })
  expect(uncertainty(0)).toBeGreaterThan(uncertainty(40))
  expect(uncertainty(40)).toBeGreaterThan(uncertainty(82))
  expect(uncertainty(82)).toBeGreaterThan(1)
})

it('builds the season input from the recordings', () => {
  const games = mapSeasonGames(espnFixture('scoreboard_season'))
  const sim = buildSeasonInput(standingsOf(espnFixture('standings')), games, NOW)

  expect(sim.teams).toHaveLength(30)
  expect(sim.teams.filter((t) => t.conference === 'East')).toHaveLength(15)
  expect(sim.teams.filter((t) => t.conference === 'West')).toHaveLength(15)
  const total = (pick: (t: (typeof sim.teams)[number]) => number) => sim.teams.reduce((sum, t) => sum + pick(t), 0)
  expect(total((t) => t.wins)).toBe(total((t) => t.losses))
  expect(total((t) => t.gamesLeft)).toBe(2 * sim.remaining.length)
  // Every remaining game is between two real teams (NBA Cup "TBD" placeholders are dropped).
  const ids = new Set(sim.teams.map((t) => t.team.id))
  expect(sim.remaining.every((g) => ids.has(g.home) && ids.has(g.away))).toBe(true)
  // Every team plays 82: games not on the schedule yet are counted as unscheduled.
  for (const team of sim.teams) expect(team.wins + team.losses + team.gamesLeft + team.unscheduled!).toBe(82)
  expect(sim.teams.some((t) => t.unscheduled)).toBe(true) // the recording is from before the NBA Cup knockouts
  expect(sim.homeCourt).toBeGreaterThan(0)
  expect(sim.homeCourt).toBeLessThan(5)
  const ratings = sim.teams.map((t) => t.rating)
  expect(Math.max(...ratings)).toBeGreaterThan(3)
  expect(Math.min(...ratings)).toBeLessThan(-3)
})

it('carries over part of last season', () => {
  const priors = priorsFrom(new Map([['A', 10], ['B', -10], ['C', 0]]))
  expect(priors.get('A')).toBeCloseTo(10 * CARRYOVER)
  expect(priors.get('B')).toBeCloseTo(-10 * CARRYOVER)
  expect(priors.get('C')).toBeCloseTo(0)
  const centred = priorsFrom(new Map([['A', 5], ['B', 3]]))
  expect(centred.get('A')! + centred.get('B')!).toBeCloseTo(0)
  // Before any games, ratings are the priors; games then pull them toward this season.
  const before = fitRatings([game('1', 'A', 'B')], ['A', 'B'], new Map([['A', 4], ['B', -4]]))
  expect(Object.fromEntries(before.rating)).toEqual({ A: 4, B: -4 })
  const games = Array.from({ length: 30 }, (_, i) => game(String(i), 'B', 'A', 120, 100))
  const later = fitRatings(games, ['A', 'B'], new Map([['A', 4], ['B', -4]])).rating
  expect(later.get('B')!).toBeGreaterThan(later.get('A')!) // 30 blowouts outweigh last season
})

it('reads last season\'s margins', () => {
  const margins = pointMargins(standingsOf(espnFixture('standings_2026')))
  expect(margins.size).toBe(30)
  expect(Math.max(...margins.values())).toBeGreaterThan(5)
})

it('gives the tiebreakers what they need', () => {
  const body = buildSeasonInput(
    standingsOf(espnFixture('standings')),
    mapSeasonGames(espnFixture('scoreboard_season')),
    NOW,
    pointMargins(standingsOf(espnFixture('standings_2026'))),
    mapDivisions(espnFixture('standings_divisions')),
  )
  const h2h = body.headToHead!
  expect(h2h).toHaveLength(30)
  expect(h2h.every((row) => row.length === 30)).toBe(true)
  // Every win in the matrix is a win on a team's record, and nobody beats itself.
  expect(h2h.map((row) => row.reduce((a, b) => a + b, 0))).toEqual(body.teams.map((t) => t.wins))
  expect(h2h.every((row, i) => row[i] === 0)).toBe(true)
  expect(new Set(body.teams.map((t) => t.division))).toEqual(new Set(['Atlantic', 'Central', 'Southeast', 'Northwest', 'Pacific', 'Southwest']))
  expect(body.teams.reduce((sum, t) => sum + t.pointDiff!, 0)).toBe(0)
})
