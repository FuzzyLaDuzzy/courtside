// The mapping cases of backend/tests/test_sim.py: win probability and season stats (the season sim's inputs come in step 5).
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { clockSeconds, mapPlayerSeasonStats, mapTeamSeasonStats, mapWinProbability, periodStart } from './sim'

it.each([
  [1, 0],
  [2, 720],
  [4, 2160],
  [5, 2880],
  [6, 3180],
])('period %i starts %i seconds in', (period, start) => {
  expect(periodStart(period)).toBe(start)
})

it('reads game clocks', () => {
  expect(clockSeconds('11:44')).toBe(704)
  expect(clockSeconds('45.2')).toBeCloseTo(45.2)
  expect(clockSeconds('')).toBeNull()
  expect(clockSeconds('oops')).toBeNull()
})

it('follows the win probability through the play-by-play', () => {
  const final = mapWinProbability(espnFixture('summary_final'))
  expect(final).not.toBeNull()
  const points = final!.points
  expect([points[0]!.elapsed, points.at(-1)!.elapsed]).toEqual([0, 2880])
  expect(points.every((p, i) => i === 0 || points[i - 1]!.elapsed <= p.elapsed)).toBe(true)
  expect(points.at(-1)!.home).toBe(0) // the Knicks lost
  expect([points.at(-1)!.awayScore, points.at(-1)!.homeScore]).toEqual([108, 105])
  expect(points.length).toBeLessThanOrEqual(400)

  const live = mapWinProbability(espnFixture('summary_live'))
  expect(live!.points.at(-1)!.period).toBe(1)

  const pre = mapWinProbability(espnFixture('summary_pre'))
  expect(pre!.points).toEqual([])
  expect(pre!.pregameHome).toBeCloseTo(0.546)
})

// ---------------------------------------------------------------------- season stats

it("each team's own stats and what its opponents average", () => {
  const stats = mapTeamSeasonStats(espnFixture('team_stats'))
  expect(stats.size).toBe(30)
  const [own, opponent] = stats.get('18')!
  expect(own.games).toBe(19)
  expect(opponent.games).toBe(19)
  expect(Math.abs(own.points - 109.37)).toBeLessThanOrEqual(0.01)
  expect(Math.abs(opponent.points - 103.4)).toBeLessThanOrEqual(0.1)
  expect(own.fga).toBeGreaterThan(own.tpa)
  expect(own.tpa).toBeGreaterThan(own.tpm)
  expect(own.tpm).toBeGreaterThan(0)
  expect(opponent.tov).toBeGreaterThan(0)
  expect(own.oreb).toBeGreaterThan(0)
  expect(own.dreb).toBeGreaterThan(0)
})

it('lists a traded player with every team he played for', () => {
  const raw = {
    categories: [{ name: 'general', names: ['gamesPlayed', 'avgMinutes'] }],
    athletes: [
      {
        athlete: { id: '1', displayName: 'Moved Twice', teamId: '20', teams: [{ id: '17' }, { id: '20' }] },
        categories: [{ name: 'general', values: [65, 37.2] }],
      },
      {
        athlete: { id: '2', displayName: 'Stayed Put', teamId: '20', teams: [{ id: '20' }] },
        categories: [{ name: 'general', values: [80, 30.0] }],
      },
    ],
  }
  const byTeam = mapPlayerSeasonStats(raw)
  const finished = new Map(byTeam.get('20')!.map((p) => [p.id, p]))
  expect(finished.get('1')!.traded).toBe(true)
  expect(finished.get('1')!.left).toBe(false)
  expect(finished.get('2')!.traded).toBe(false)
  const earlier = byTeam.get('17')!
  expect(earlier.map((p) => p.id)).toEqual(['1'])
  expect(earlier[0]!.left).toBe(true)
})

const onePlayer = (names: string[], values: unknown[], category = 'general') => ({
  categories: [{ name: 'general', names }], // the stat names; the player's category may have none
  athletes: [{ athlete: { id: '1', displayName: 'A Player', teamId: '20' }, categories: [{ name: category, values }] }],
})

it('lets a later repeated stat name win, as Python does', () => {
  const [player] = mapPlayerSeasonStats(onePlayer(['avgPoints', 'avgPoints'], [1, 2])).get('20')!
  expect(player!.points).toBe(2)
})

it('ignores a stat named constructor', () => {
  const [player] = mapPlayerSeasonStats(onePlayer(['gamesPlayed'], [5], 'constructor')).get('20')!
  expect(player!.points).toBe(0)
  expect(player!.games).toBe(0)
})
