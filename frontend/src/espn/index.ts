import { ApiError, type RequestOptions } from '@/api/client'
import type {
  Calendar,
  GameDetail,
  GameSummary,
  LeagueLeaders,
  PlayerDetail,
  Scoreboard,
  SearchResults,
  Standings,
  TeamDetail,
  TeamSchedule,
} from '@/api/types'
import { mapGamelog, mapOverview } from './athletes'
import { mapGameDetail } from './boxscore'
import { ESPN_SITE, ESPN_WEB, espnJSON } from './client'
import { mapLeaders } from './leaders'
import { mapCalendar, mapScoreboard } from './mappers'
import { mapPlayerSearch, mapSchedule, mapStandings, mapTeamOverview, type TeamOverview } from './teams'

const ATHLETES = `${ESPN_WEB}/common/v3/sports/basketball/nba/athletes`
// Same host as the site API, but the v3 path.
const LEADERS = `${ESPN_SITE.replace('/apis/site/v2/', '/apis/site/v3/')}/leaders`

/** A settled request's JSON; `missing` (when given) if ESPN has nothing there; otherwise its error. */
function settled(result: PromiseSettledResult<unknown>, missing?: unknown): unknown {
  if (result.status === 'fulfilled') return result.value
  if (missing !== undefined && result.reason instanceof ApiError && result.reason.kind === 'not_found') return missing
  throw result.reason
}

/** The team page and its schedule share these four requests, as on the server (provider.py, service.py). */
async function teamParts(id: string, options?: RequestOptions): Promise<[TeamOverview, GameSummary[]]> {
  const team = `${ESPN_SITE}/teams/${encodeURIComponent(id)}`
  const [info, roster, season, playoffs] = await Promise.allSettled([
    // With the slash: the same team, but only this address lets a browser read it (CORS). ESPN
    // answers a team it doesn't know with a placeholder, so a 404 here means the address is gone:
    // leave the team to the server then.
    espnJSON(`${team}/`, undefined, options).catch((error: unknown) => {
      throw error instanceof ApiError && error.kind === 'not_found' ? new ApiError('server', 'ESPN no longer serves teams/{id}/') : error
    }),
    espnJSON(`${team}/roster`, undefined, options),
    espnJSON(`${team}/schedule`, undefined, options),
    espnJSON(`${team}/schedule`, { seasontype: 3 }, options),
  ])
  // In the server's order: the team, then its roster (none is fine), then the season. The playoff
  // schedule, empty most of the year, never fails the page.
  const overview = mapTeamOverview(settled(info), settled(roster, {}))
  if (overview === null) throw new ApiError('not_found', `ESPN has no team ${id}`)
  return [overview, mapSchedule(settled(season), playoffs.status === 'fulfilled' ? playoffs.value : {})]
}

/**
 * The screens the app reads from ESPN itself: the same requests, the same rules for missing parts
 * and the same results as the server's (backend/app/providers/espn/provider.py and service.py).
 */
export const espn = {
  scoreboard: async (date: string, options?: RequestOptions): Promise<Scoreboard> =>
    mapScoreboard(await espnJSON(`${ESPN_SITE}/scoreboard`, { dates: date }, options), date),
  // Any scoreboard carries the season's game days; today's is the one the browser most likely has.
  calendar: async (options?: RequestOptions): Promise<Calendar> => mapCalendar(await espnJSON(`${ESPN_SITE}/scoreboard`, undefined, options)),
  game: async (id: string, options?: RequestOptions): Promise<GameDetail> => {
    const detail = mapGameDetail(await espnJSON(`${ESPN_SITE}/summary`, { event: id }, options))
    if (detail === null) throw new ApiError('server', 'ESPN game summary had no usable header') // the server may read it better
    return detail
  },
  player: async (id: string, options?: RequestOptions): Promise<PlayerDetail> => {
    const athlete = `${ATHLETES}/${encodeURIComponent(id)}`
    const [bio, stats, log] = await Promise.allSettled([
      espnJSON(athlete, undefined, options),
      espnJSON(`${athlete}/overview`, undefined, options),
      espnJSON(`${athlete}/gamelog`, undefined, options),
    ])
    // In the server's order: the bio, then the averages and the game log (none yet: a player who hasn't played).
    const overview = mapOverview(settled(bio), settled(stats, {}))
    const games = mapGamelog(settled(log, {}))
    if (overview === null) throw new ApiError('not_found', `ESPN has no player ${id}`)
    return { ...overview, games }
  },
  team: async (id: string, options?: RequestOptions): Promise<TeamDetail> => {
    const [overview, games] = await teamParts(id, options)
    const finished = games.filter((g) => g.status.state === 'post')
    const coming = games.filter((g) => ['in', 'pre', 'postponed'].includes(g.status.state))
    return { ...overview, lastGames: finished.slice(-5).reverse(), nextGames: coming.slice(0, 5) }
  },
  teamSchedule: async (id: string, options?: RequestOptions): Promise<TeamSchedule> => {
    const [overview, games] = await teamParts(id, options)
    return { team: overview.team, games }
  },
  standings: async (options?: RequestOptions): Promise<Standings> => {
    const [season, conferences] = mapStandings(await espnJSON(`${ESPN_WEB}/v2/sports/basketball/nba/standings`, undefined, options))
    if (!conferences.length) throw new ApiError('server', 'ESPN standings had no conferences') // the server may read them better
    return { season, conferences }
  },
  leaders: async (options?: RequestOptions): Promise<LeagueLeaders> => {
    const leaders = mapLeaders(await espnJSON(LEADERS, undefined, options))
    if (!leaders.categories.length) throw new ApiError('server', 'ESPN leaders had no categories')
    return leaders
  },
  search: async (q: string, options?: RequestOptions): Promise<SearchResults> => {
    // The server turns these away (422, counting characters as Python does): leave them to it.
    const length = [...q].length
    if (length < 2 || length > 50) throw new ApiError('server', 'Left to the server: a search is 2 to 50 characters')
    const query = q.toLowerCase().split(/\s+/).filter(Boolean).join(' ')
    const params = { query, limit: 12, mode: 'prefix', type: 'player', sport: 'basketball', league: 'nba' }
    return { query, players: mapPlayerSearch(await espnJSON(`${ESPN_WEB}/common/v3/search`, params, options)) }
  },
}
