// The mapper cases of backend/tests/test_history.py.
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapCareer, mapRecord } from './history'

it('a career by season, newest first', () => {
  const career = mapCareer(espnFixture('athlete_stats'))
  const years = career.seasons.map((s) => s.season)
  expect(years).toEqual([...years].sort((a, b) => b - a))
  const latest = career.seasons[0]!
  expect(latest.label).toBe('2026-27')
  expect(latest.team?.abbreviation).toBe('NY')
  expect(latest.games).toBe(19)
  expect(latest.points).toBeCloseTo(26.2)
  expect(latest.fgPct).toBeCloseTo(42.7)
  expect(latest.ftPct).toBeCloseTo(81.3)
  const rookie = career.seasons.at(-1)!
  expect(rookie.label).toBe('2018-19')
  expect(rookie.team?.abbreviation).toBe('DAL')
  expect(career.career?.games).toBe(580)
  expect(career.career?.label).toBe('Career')

  const playoffs = mapCareer(espnFixture('athlete_stats_playoffs'))
  expect(playoffs.seasons.length).toBeGreaterThan(0)
  expect(playoffs.seasons.every((s) => s.games > 0)).toBe(true)
})

it('a season split by a trade has a row per team, then the total', () => {
  const raw = {
    teams: {
      'houston-rockets': { id: '10', abbreviation: 'HOU', displayName: 'Houston Rockets' },
      'brooklyn-nets': { id: '17', abbreviation: 'BKN', displayName: 'Brooklyn Nets' },
    },
    categories: [
      {
        name: 'averages',
        names: ['gamesPlayed', 'avgPoints'],
        totals: ['44', '24.6'],
        statistics: [
          { season: { year: 2021, displayName: '2020-21' }, teamSlug: 'houston-rockets', stats: ['8', '24.8'] },
          { season: { year: 2021, displayName: '2020-21' }, teamSlug: 'brooklyn-nets', stats: ['36', '24.6'] },
          { season: { year: 2021, displayName: '2020-21' }, teamSlug: '2020-21 Totals', stats: ['44', '24.6'] },
        ],
      },
    ],
  }
  const rows = mapCareer(raw).seasons.map((r) => [r.team?.abbreviation ?? null, r.total, r.games])
  expect(rows).toEqual([
    ['HOU', false, 8],
    ['BKN', false, 36],
    [null, true, 44],
  ])
})

it('an empty career', () => {
  expect(mapCareer({})).toEqual({ seasons: [], career: null })
})

it("a team's record", () => {
  expect(mapRecord(espnFixture('team_record_2026'))).toBe('53-29')
  expect(mapRecord({ items: [] })).toBeNull()
})

it('made and attempted per game are read from "7.1-14.7"', () => {
  const latest = mapCareer(espnFixture('athlete_stats')).seasons[0]!
  expect(latest.fgm).toBeCloseTo(8.9)
  expect(latest.fga).toBeCloseTo(20.8)
  expect(latest.tpa).not.toBeNull()
  expect(latest.fta).not.toBeNull()
})
