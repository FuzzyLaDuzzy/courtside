// The server's own output for recorded ESPN responses (written by backend/tests/espn_golden.py):
// the app's mappers must give exactly the same JSON, or a screen would change depending on who asked ESPN.
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapGamelog, mapOverview } from './athletes'
import { mapGameDetail } from './boxscore'
import { mapCareer, mapRecord } from './history'
import { mapLeaders } from './leaders'
import { mapCalendar, mapScoreboard } from './mappers'
import { mapPlayerSeasonStats, mapTeamSeasonStats } from './sim'
import { mapPlayerSearch, mapSchedule, mapStandings, mapTeamList, mapTeamOverview } from './teams'

interface Golden {
  fixtures: string[]
  mapper: keyof typeof MAPPERS
  args: string[]
  output: unknown
}

const goldens = import.meta.glob<Golden>('./golden/*.json', { eager: true, import: 'default' })

/** Each mapper gets the case's fixtures, then its arguments, as the server's does. */
const MAPPERS = {
  scoreboard: ([raw], [date]) => mapScoreboard(raw, date!),
  calendar: ([raw]) => mapCalendar(raw),
  game: ([raw]) => mapGameDetail(raw),
  team_overview: ([team, roster]) => mapTeamOverview(team, roster),
  schedule: (raws) => mapSchedule(...raws),
  standings: ([raw]) => mapStandings(raw),
  search: ([raw]) => mapPlayerSearch(raw),
  player_overview: ([athlete, overview]) => mapOverview(athlete, overview),
  gamelog: ([raw]) => mapGamelog(raw),
  leaders: ([raw]) => mapLeaders(raw),
  teams: ([raw]) => mapTeamList(raw),
  career: ([raw]) => mapCareer(raw),
  record: ([raw]) => mapRecord(raw),
  // The server's dicts by team id are Maps here: compared as the JSON objects they'd be.
  team_stats: ([raw]) => Object.fromEntries(mapTeamSeasonStats(raw)),
  player_stats: ([raw]) => Object.fromEntries(mapPlayerSeasonStats(raw)),
} satisfies Record<string, (raws: unknown[], args: string[]) => unknown>

it.each(Object.entries(goldens))('%s matches the server', (_, golden) => {
  expect(MAPPERS[golden.mapper](golden.fixtures.map(espnFixture), golden.args)).toEqual(golden.output)
})

it('covers every golden file the server wrote', () => {
  expect(Object.keys(goldens)).toHaveLength(21)
})
