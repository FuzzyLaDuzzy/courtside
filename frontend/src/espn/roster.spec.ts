// test_team_split_uses_the_row_for_that_team (backend/tests/test_history.py).
import { expect, it } from 'vitest'
import type { CareerSplit, SeasonLine } from '@/api/types'
import { makeSimPlayer, makeTeam } from '@/test/factories'
import { rotation } from './matchup'
import { teamSplit } from './roster'

const team = (id: string) => makeTeam({ id, abbreviation: id, name: id, displayName: id })

const season = (fields: Partial<SeasonLine>): SeasonLine => ({
  season: 2022,
  label: '2021-22',
  team: null,
  total: false,
  games: 0,
  starts: null,
  minutes: null,
  points: null,
  rebounds: null,
  assists: null,
  steals: null,
  blocks: null,
  turnovers: null,
  fgPct: null,
  tpPct: null,
  ftPct: null,
  fgm: null,
  fga: null,
  tpm: null,
  tpa: null,
  ftm: null,
  fta: null,
  ...fields,
})

it("a traded player's numbers with one team come from that team's row", () => {
  const career: CareerSplit = {
    seasons: [
      season({ team: team('17'), games: 44, points: 22.5, fgm: 7.0, fga: 17.0 }),
      season({ team: team('20'), games: 21, points: 21.0, fgm: 6.0, fga: 15.0 }),
      season({ total: true, games: 65, points: 22.0 }),
    ],
    career: null,
  }
  const combined = makeSimPlayer({ id: '1', games: 65, minutes: 37, points: 22.0, traded: true })
  const withNets = teamSplit(combined, career, 2022, '17')
  expect([withNets.games, withNets.points, withNets.fga, withNets.minutes]).toEqual([44, 22.5, 17.0, 37])
  expect(teamSplit(combined, career, 2022, '99')).toBe(combined) // no row: unchanged
  expect(teamSplit(combined, career, 2023, '17')).toBe(combined)

  const gone = { ...combined, left: true }
  expect(rotation([gone, combined], null)).toEqual([combined]) // the matchup sim uses today's roster
})
