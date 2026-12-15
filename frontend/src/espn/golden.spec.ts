// The server's own output for recorded ESPN responses (written by backend/tests/espn_golden.py):
// the app's mappers must give exactly the same JSON, or a screen would change depending on who asked ESPN.
import { expect, it } from 'vitest'
import type { Standings } from '@/api/types'
import { closeDeep, espnFixture } from '@/test/espn'
import { mapGamelog, mapOverview } from './athletes'
import { buildBacktest } from './backtest'
import { mapGameDetail } from './boxscore'
import { mapCareer, mapRecord } from './history'
import { mapLeaders } from './leaders'
import { mapCalendar, mapScoreboard } from './mappers'
import { buildSeasonInput, pointMargins } from './season'
import { mapPlayerSeasonStats, mapSeasonGames, mapTeamSeasonStats } from './sim'
import { mapDivisions, mapPlayerSearch, mapSchedule, mapStandings, mapTeamList, mapTeamOverview } from './teams'

interface Golden {
  fixtures: string[]
  mapper: keyof typeof MAPPERS
  args: string[]
  output: unknown
}

/** Standings as the server's provider builds them from one response. */
function standingsOf(raw: unknown): Standings {
  const [season, conferences] = mapStandings(raw)
  return { season, conferences }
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
  season_games: ([raw]) => mapSeasonGames(raw),
  past_season_games: ([raw], [season]) => ({
    regular: mapSeasonGames(raw, [2], Number(season)),
    postseason: mapSeasonGames(raw, [3], Number(season)),
  }),
  divisions: ([raw]) => Object.fromEntries(mapDivisions(raw)),
  // The whole odds input, assembled as the server does it, on a fixed clock.
  season_input: ([scoreboard, standings, last, divisions], [now]) =>
    buildSeasonInput(standingsOf(standings), mapSeasonGames(scoreboard), new Date(now!), pointMargins(standingsOf(last)), mapDivisions(divisions)),
  backtest: ([scoreboard, standings, before, divisions], [season, now]) =>
    buildBacktest(
      Number(season),
      mapSeasonGames(scoreboard, [2], Number(season)),
      mapSeasonGames(scoreboard, [3], Number(season)),
      standingsOf(standings),
      pointMargins(standingsOf(before)),
      mapDivisions(divisions),
      new Date(now!),
    ),
} satisfies Record<string, (raws: unknown[], args: string[]) => unknown>

it.each(Object.entries(goldens))('%s matches the server', (_, golden) => {
  const output = MAPPERS[golden.mapper](golden.fixtures.map(espnFixture), golden.args)
  // The replay's floats come from C's erf and log, whose last digits differ between platforms.
  if (golden.mapper === 'backtest') expect(closeDeep(output, golden.output)).toBeNull()
  else expect(output).toEqual(golden.output)
})

it('covers every golden file the server wrote', () => {
  expect(Object.keys(goldens)).toHaveLength(26)
})
