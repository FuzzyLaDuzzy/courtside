import { describe, expect, it } from 'vitest'
import type { SeasonSimInput, SimGame, SimTeam, TeamRef } from '@/api/types'
import { simulateSeason } from './season'

const ref = (id: string): TeamRef => ({
  id,
  abbreviation: `T${id}`,
  name: `Team ${id}`,
  displayName: `Team ${id}`,
  location: null,
  color: null,
  altColor: null,
  logo: null,
  logoDark: null,
})

/** 30 teams, 15 per conference; team "1" is by far the best, team "30" the worst. */
function league(): SeasonSimInput {
  const teams: SimTeam[] = Array.from({ length: 30 }, (_, i) => ({
    team: ref(String(i + 1)),
    conference: i < 15 ? 'East' : 'West',
    wins: 10,
    losses: 10,
    rating: i === 0 ? 12 : 6 - (i % 15) * 0.8,
    uncertainty: 2,
    gamesLeft: 0,
  }))
  const remaining: SimGame[] = []
  let id = 0
  for (const a of teams) {
    for (const b of teams) {
      if (a === b || a.conference !== b.conference) continue
      remaining.push({ id: String(++id), date: null, home: a.team.id, away: b.team.id })
      a.gamesLeft++
      b.gamesLeft++
    }
  }
  return { season: '2026-27', updated: '2026-11-29T00:00:00Z', homeCourt: 2.5, gameSd: 12, teams, remaining }
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

describe('simulateSeason', () => {
  const input = league()
  const odds = simulateSeason(input, { sims: 600, seed: 7 })
  const byId = new Map(odds.teams.map((t) => [t.id, t]))

  it('produces consistent probabilities', () => {
    for (const team of odds.teams) {
      expect(sum(team.seeds)).toBeCloseTo(1, 6)
      expect(team.top6 + team.playIn).toBeLessThanOrEqual(1 + 1e-9)
      expect(team.playoffs).toBeGreaterThanOrEqual(team.secondRound)
      expect(team.secondRound).toBeGreaterThanOrEqual(team.confFinals)
      expect(team.confFinals).toBeGreaterThanOrEqual(team.finals)
      expect(team.finals).toBeGreaterThanOrEqual(team.title)
      expect(team.projectedWins + team.projectedLosses).toBeCloseTo(team.wins + team.losses + input.teams.find((t) => t.team.id === team.id)!.gamesLeft, 6)
    }
    for (const conference of ['East', 'West']) {
      const teams = odds.teams.filter((t) => t.conference === conference)
      expect(sum(teams.map((t) => t.playoffs))).toBeCloseTo(8, 6)
      expect(sum(teams.map((t) => t.top6))).toBeCloseTo(6, 6)
      expect(sum(teams.map((t) => t.finals))).toBeCloseTo(1, 6)
    }
    expect(sum(odds.teams.map((t) => t.title))).toBeCloseTo(1, 6)
  })

  it('favours the stronger teams', () => {
    const best = byId.get('1')!
    const worst = byId.get('15')!
    expect(best.title).toBe(Math.max(...odds.teams.map((t) => t.title)))
    expect(best.seeds[0]).toBeGreaterThan(0.6)
    expect(worst.playoffs).toBeLessThan(0.15)
    expect(best.projectedWins).toBeGreaterThan(worst.projectedWins + 10)
  })

  it('is repeatable with the same seed', () => {
    expect(simulateSeason(input, { sims: 200, seed: 3 })).toEqual(simulateSeason(input, { sims: 200, seed: 3 }))
  })

  it('respects the games you decide', () => {
    const team = input.teams[14]!
    const mine = input.remaining.filter((g) => g.home === team.team.id || g.away === team.team.id)
    const allWins = Object.fromEntries(mine.map((g) => [g.id, g.home === team.team.id ? 'home' : 'away'] as const))
    const allLosses = Object.fromEntries(mine.map((g) => [g.id, g.home === team.team.id ? 'away' : 'home'] as const))
    const winning = simulateSeason(input, { sims: 100, seed: 1, overrides: allWins }).teams.find((t) => t.id === team.team.id)!
    const losing = simulateSeason(input, { sims: 100, seed: 1, overrides: allLosses }).teams.find((t) => t.id === team.team.id)!
    expect(winning.projectedWins).toBe(team.wins + team.gamesLeft)
    expect(losing.projectedWins).toBe(team.wins)
    expect(winning.seeds[0]).toBeGreaterThan(0.9)
    expect(losing.playoffs).toBe(0)
  })
})

describe('single-game chances', () => {
  it('uses ratings, home court and uncertainty', async () => {
    const { homeWinChance, normalCdf } = await import('./season')
    expect(normalCdf(0)).toBeCloseTo(0.5, 7)
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3)
    expect(normalCdf(-1)).toBeCloseTo(0.1587, 4)
    const input = league()
    const even = homeWinChance(input, '2', '17') // equal ratings: only home court
    expect(even).toBeGreaterThan(0.5)
    expect(even).toBeLessThan(0.6)
    expect(homeWinChance(input, '1', '15')).toBeGreaterThan(0.85)
  })
})

describe('unscheduled games', () => {
  it('counts toward the projected record', () => {
    const input = league()
    input.teams[0]!.unscheduled = 2
    const odds = simulateSeason(input, { sims: 200, seed: 4 })
    const team = odds.teams.find((t) => t.id === input.teams[0]!.team.id)!
    expect(team.projectedWins + team.projectedLosses).toBeCloseTo(20 + input.teams[0]!.gamesLeft + 2, 6)
    expect(team.projectedWins).toBeGreaterThan(10 + input.teams[0]!.gamesLeft * 0.5) // the best team wins most of them
  })
})
