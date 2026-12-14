// The matchup cases of backend/tests/test_sim.py.
import { expect, it } from 'vitest'
import { ApiError } from '@/api/client'
import type { RosterPlayer, TeamRates } from '@/api/types'
import { espnFixture } from '@/test/espn'
import { makeSimPlayer, makeTeam } from '@/test/factories'
import { buildMatchup, leagueAverage, ROTATION, rotation } from './matchup'
import { mapPlayerSeasonStats, mapTeamSeasonStats } from './sim'

const rosterPlayer = (fields: Pick<RosterPlayer, 'id' | 'name' | 'injury'>): RosterPlayer => ({
  jersey: null,
  position: null,
  positionName: null,
  headshot: null,
  height: null,
  weight: null,
  age: null,
  experience: null,
  ...fields,
})

it('the average team', () => {
  const league = leagueAverage(mapTeamSeasonStats(espnFixture('team_stats')))
  expect(league.points).toBeGreaterThan(100)
  expect(league.points).toBeLessThan(125)
})

it("rounds the average team's games half to even", () => {
  const none: TeamRates = { games: 0, points: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, tov: 0, stl: 0, blk: 0 }
  const line = (games: number): [TeamRates, TeamRates] => [{ ...none, games, points: 100 }, none]
  const stats = new Map([
    ['1', line(18)],
    ['2', line(19)],
  ])
  expect(leagueAverage(stats).games).toBe(18)
})

it("a team's rotation: who has played, most minutes first, with today's injuries", () => {
  const knicks = mapPlayerSeasonStats(espnFixture('player_stats')).get('18')!
  expect(knicks[0]!.minutes).toBeGreaterThanOrEqual(knicks.at(-1)!.minutes)
  const brunson = knicks.find((p) => p.name === 'Jalen Brunson')!
  expect(brunson.points).toBeGreaterThan(20)
  expect(brunson.games).toBeGreaterThan(10)
  expect(brunson.headshot).toContain('combiner')

  const roster = [rosterPlayer({ id: brunson.id, name: brunson.name, injury: 'Day-To-Day' })]
  const bench = Array.from({ length: 20 }, (_, i) => makeSimPlayer({ id: String(i), games: 1, minutes: 1.0 }))
  const unused = makeSimPlayer({ id: 'x', name: 'Unused' })
  const picked = rotation([...knicks, ...bench, unused], roster)
  expect(picked).toHaveLength(ROTATION)
  expect(picked[0]!.id).toBe(brunson.id)
  expect(picked[0]!.injury).toBe('Day-To-Day')
  expect(picked.some((p) => p.id === 'x')).toBe(false)
})

it('does not know a team without season stats', () => {
  const stats = mapTeamSeasonStats(espnFixture('team_stats'))
  const teams = [makeTeam({ id: '18' }), makeTeam({ id: '99', abbreviation: 'NO' })]
  const call = () => buildMatchup('99', '18', teams, stats, new Map(), null, new Map())
  expect(call).toThrow(ApiError)
  try {
    call()
  } catch (error) {
    expect((error as ApiError).kind).toBe('not_found')
  }
})
