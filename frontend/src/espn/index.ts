import { ApiError, type RequestOptions } from '@/api/client'
import type {
  Backtest,
  Calendar,
  DayRatings,
  DayRecap,
  GameDetail,
  GameRating,
  GameRecap,
  GameSummary,
  GuessPlayer,
  LeagueLeaders,
  Matchup,
  Move,
  NewsStory,
  PlayerDetail,
  PlayerSeasons,
  RosterPlayer,
  Scoreboard,
  SearchResults,
  SeasonSimInput,
  SimPlayer,
  Standings,
  TeamDetail,
  TeamList,
  TeamSchedule,
  TeamSeason,
} from '@/api/types'
import { leagueToday } from '@/lib/dates'
import { recapGame } from '@/lib/recap'
import { readSaved, writeSaved } from '@/lib/savedData'
import { currentSeason, seasonLabel } from '@/lib/sim'
import { mapGamelog, mapOverview } from './athletes'
import { mapGameDetail } from './boxscore'
import { ESPN_CORE, ESPN_PLAYERS, ESPN_SITE, ESPN_STORIES, ESPN_WEB, espnJSON } from './client'
import { mapCareer, mapRecord } from './history'
import { mapLeaders } from './leaders'
import { mapCalendar, mapScoreboard } from './mappers'
import { buildMatchup } from './matchup'
import { mapMoves, mapNews } from './news'
import { dicts, dig, toInt, toStr } from './parse'
import { teamSplit } from './roster'
import { buildSeasonInput, pointMargins } from './season'
import { seasonGames, seasonsRunner } from './seasons'
import { mapPlayerSeasonStats, mapTeamSeasonStats } from './sim'
import { mapDivisions, mapPlayerSearch, mapSchedule, mapStandings, mapTeamList, mapTeamOverview, type TeamOverview } from './teams'

const ATHLETES = `${ESPN_WEB}/common/v3/sports/basketball/nba/athletes`
const STATISTICS = `${ESPN_WEB}/common/v3/sports/basketball/nba/statistics`
const ESPN_ID = /^\d{1,12}$/ // the ids the server accepts (api.py)
// Same host as the site API, but the v3 path.
const LEADERS = `${ESPN_SITE.replace('/apis/site/v2/', '/apis/site/v3/')}/leaders`
const STANDINGS = `${ESPN_WEB}/v2/sports/basketball/nba/standings`

/** A settled request's JSON; `missing` (when given) if ESPN has nothing there; otherwise its error. */
function settled(result: PromiseSettledResult<unknown>, missing?: unknown): unknown {
  if (result.status === 'fulfilled') return result.value
  if (missing !== undefined && result.reason instanceof ApiError && result.reason.kind === 'not_found') return missing
  throw result.reason
}

/**
 * How long a day's scoreboard request is reused: Scores asks for the ratings as soon as it has
 * scores (saved ones included, while the fresh ones are still downloading), and when they arrive.
 */
const BOARD_REUSE_MS = 10_000
/** Each day's latest scoreboard request, so the ratings don't download it again (the server's cache did that). */
const boards = new Map<string, { board: Promise<Scoreboard>; at: number }>()

function scoreboard(date: string, options?: RequestOptions): Promise<Scoreboard> {
  const board = espnJSON(`${ESPN_SITE}/scoreboard`, { dates: date }, options).then((raw) => mapScoreboard(raw, date))
  boards.set(date, { board, at: Date.now() })
  return board
}

async function game(id: string, options?: RequestOptions): Promise<GameDetail> {
  const detail = mapGameDetail(await espnJSON(`${ESPN_SITE}/summary`, { event: id }, options))
  if (detail === null) throw new ApiError('server', 'ESPN game summary had no usable header') // the server may read it better
  return detail
}

/** How long a live game's rating is reused: Scores refreshes every 30 s, and a summary is ~50 KB. */
const LIVE_RATING_MS = 2 * 60_000
/** What the ratings and the recap take from each game's summary, kept while the app runs: for good once the game is over, as it can't change. */
interface Read {
  recap: GameRecap
  final: boolean
  at: number
}
const read = new Map<string, Read>()

/** Reads the summaries of a day's started games. One that fails is left out, or keeps its last reading, as the server's cache would. */
async function startedGames(date: string, options?: RequestOptions): Promise<{ started: GameSummary[]; kept: Read[] }> {
  const kept = boards.get(date)
  const board = await (kept !== undefined && Date.now() - kept.at < BOARD_REUSE_MS
    ? kept.board.catch(() => scoreboard(date, options)) // Scores' request failed (or was cancelled): try once more
    : scoreboard(date, options))
  const started = board.games.filter((g) => g.status.state === 'in' || g.status.state === 'post')
  const now = Date.now()
  const due = started.filter((g) => {
    const kept = read.get(g.id)
    if (kept === undefined) return true
    // Over on the scoreboard: ask now. Scores stops refreshing with the last game, so there may be no later.
    return !kept.final && (g.status.state === 'post' || now - kept.at >= LIVE_RATING_MS)
  })
  const details = await Promise.allSettled(due.map((g) => game(g.id, options)))
  due.forEach((g, i) => {
    const detail = details[i]!
    if (detail.status === 'fulfilled') {
      read.set(g.id, { recap: recapGame(detail.value), final: detail.value.game.status.state === 'post', at: now })
    }
  })
  return { started, kept: started.map((g) => read.get(g.id)).filter((kept) => kept !== undefined) }
}

/** How exciting each started game of a day is, from each game's play-by-play (service.ratings). */
async function ratings(date: string, options?: RequestOptions): Promise<DayRatings> {
  const { kept } = await startedGames(date, options)
  return { date, games: kept.map(({ recap }) => recap.rating).filter((rating): rating is GameRating => Boolean(rating)) }
}

/** A day's finished games: who played best, how good each was and who was expected to win. */
async function recap(date: string, options?: RequestOptions): Promise<DayRecap> {
  const { started, kept } = await startedGames(date, options)
  const games = kept.filter(({ final }) => final).map(({ recap }) => recap)
  if (!games.length && started.some((g) => g.status.state === 'post')) throw new ApiError('server', 'No summary of a finished game could be read')
  return { date, games }
}

const teamUrl = (id: string) => `${ESPN_SITE}/teams/${encodeURIComponent(id)}`

/** A team and its roster (none is fine), as the server's team_overview (provider.py). */
async function teamOverview(id: string, options?: RequestOptions): Promise<TeamOverview> {
  const [info, roster] = await Promise.allSettled([
    // With the slash: the same team, but only this address lets a browser read it (CORS). ESPN
    // answers a team it doesn't know with a placeholder, so a 404 here means the address is gone:
    // leave the team to the server then.
    espnJSON(`${teamUrl(id)}/`, undefined, options).catch((error: unknown) => {
      throw error instanceof ApiError && error.kind === 'not_found' ? new ApiError('server', 'ESPN no longer serves teams/{id}/') : error
    }),
    espnJSON(`${teamUrl(id)}/roster`, undefined, options),
  ])
  const overview = mapTeamOverview(settled(info), settled(roster, {}))
  if (overview === null) throw new ApiError('not_found', `ESPN has no team ${id}`)
  return overview
}

/** The team page and its schedule share these four requests, as on the server (provider.py, service.py). */
async function teamParts(id: string, options?: RequestOptions): Promise<[TeamOverview, GameSummary[]]> {
  const [overview, season, playoffs] = await Promise.allSettled([
    teamOverview(id, options),
    espnJSON(`${teamUrl(id)}/schedule`, undefined, options),
    espnJSON(`${teamUrl(id)}/schedule`, { seasontype: 3 }, options),
  ])
  // In the server's order: the team, then the season. The playoff schedule, empty most of the
  // year, never fails the page.
  return [settled(overview) as TeamOverview, mapSchedule(settled(season), playoffs.status === 'fulfilled' ? playoffs.value : {})]
}

async function teamList(options?: RequestOptions): Promise<TeamList> {
  // ESPN sends the header that lets a browser read its team list only when the request that filled
  // its cache sent one, and other clients ask for the plain address without it. Nobody else asks
  // for this address, so ESPN's copy of it is always one the app filled.
  const teams = mapTeamList(await espnJSON(`${ESPN_SITE}/teams`, { cors: 1 }, options))
  if (!teams.length) throw new ApiError('server', 'ESPN team list was empty') // the server may read it better
  return { teams }
}

/** This season's standings, or a past season's (the year it ends). */
async function standings(options?: RequestOptions, season?: number): Promise<Standings> {
  const [label, conferences] = mapStandings(await espnJSON(STANDINGS, season ? { season } : undefined, options))
  if (!conferences.length) throw new ApiError('server', 'ESPN standings had no conferences') // the server may read them better
  return { season: label, conferences }
}

/** Team id to division name ("Atlantic", ...). */
async function divisions(options?: RequestOptions): Promise<Map<string, string>> {
  const result = mapDivisions(await espnJSON(STANDINGS, { level: 3 }, options))
  if (!result.size) throw new ApiError('server', 'ESPN standings had no divisions')
  return result
}

/** Per-game averages for every season of a career: none yet is fine, and so are no playoffs. */
async function playerSeasons(id: string, options?: RequestOptions): Promise<PlayerSeasons> {
  const url = `${ATHLETES}/${encodeURIComponent(id)}/stats`
  const [regular, playoffs] = await Promise.allSettled([espnJSON(url, { seasontype: 2 }, options), espnJSON(url, { seasontype: 3 }, options)])
  return { regular: mapCareer(settled(regular, {})), playoffs: mapCareer(playoffs.status === 'fulfilled' ? playoffs.value : {}) }
}

/** Every player's per-game averages by team: this season (`null`) or a finished one. */
async function playersByTeam(season: number | null, options?: RequestOptions): Promise<Map<string, SimPlayer[]>> {
  const params = season === null ? { limit: 1000, seasontype: 2 } : { limit: 1000, seasontype: 2, season }
  return mapPlayerSeasonStats(await espnJSON(`${STATISTICS}/byathlete`, params, options))
}

/** Everyone with season stats, most minutes first, for "Guess the player". */
async function guessPlayers(options?: RequestOptions): Promise<GuessPlayer[]> {
  const [byTeam, list, { conferences }] = await Promise.all([
    playersByTeam(null, options),
    espnJSON(ESPN_PLAYERS, { limit: 1000, active: 'true' }, options),
    standings(options),
  ])
  const bios = new Map(dicts(dig(list, 'items')).map((bio) => [toStr(bio.id), bio]))
  const players = conferences
    .flatMap(({ shortName, entries }) =>
      entries.flatMap(({ team }) => (byTeam.get(team.id) ?? []).filter((p) => !p.left).map((p) => ({ ...p, team, conference: shortName }))),
    )
    .sort((a, b) => b.games * b.minutes - a.games * a.minutes)
    .flatMap(({ id, name, headshot, team, conference, position }): GuessPlayer[] => {
      const height = toInt(bios.get(id)?.height)
      const age = toInt(bios.get(id)?.age)
      // ESPN calls a few players PF or SG and the rest just F or G.
      return position && height && age ? [{ id, name, headshot, team, conference, position: position.slice(-1), height, age }] : []
    })
  if (!players.length) throw new ApiError('server', 'ESPN had no players to guess')
  return players
}

/** Traded players' combined lines swapped for their numbers with this team, from their careers. */
async function withTeamSplits(players: SimPlayer[], season: number, teamId: string, options?: RequestOptions): Promise<SimPlayer[]> {
  const traded = players.filter((p) => p.traded)
  const careers = await Promise.allSettled(traded.map((p) => playerSeasons(p.id, options)))
  const splits = new Map<string, SimPlayer>()
  traded.forEach((player, i) => {
    const career = careers[i]!
    if (career.status === 'fulfilled') splits.set(player.id, teamSplit(player, career.value.regular, season, teamId))
  })
  return players.map((p) => splits.get(p.id) ?? p)
}

/**
 * The screens the app reads from ESPN itself: the same requests, the same rules for missing parts
 * and the same results as the server's (backend/app/providers/espn/provider.py and service.py). The
 * news and the moves are the app's alone.
 */
export const espn = {
  scoreboard,
  ratings,
  recap,
  guessPlayers,
  // Any scoreboard carries the season's game days; today's is the one the browser most likely has.
  calendar: async (options?: RequestOptions): Promise<Calendar> => mapCalendar(await espnJSON(`${ESPN_SITE}/scoreboard`, undefined, options)),
  game,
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
  teams: teamList,
  standings,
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
  playerSeasons,
  /** Who played for a team in a season, with their averages there, and the team's record. */
  teamSeason: async (id: string, season: number, options?: RequestOptions): Promise<TeamSeason> => {
    // The server turns these away (422): leave them to it.
    if (!ESPN_ID.test(id) || !Number.isInteger(season) || season < 2002 || season > 2100) {
      throw new ApiError('server', 'Left to the server: a team id and a season from 2002 to 2100')
    }
    const current = currentSeason(leagueToday())
    if (season > current) throw new ApiError('not_found', `The ${season} season hasn't started`)
    const [players, record, { teams }] = await Promise.all([
      playersByTeam(season === current ? null : season, options),
      espnJSON(`${ESPN_CORE}/seasons/${season}/types/2/teams/${id}/record`, undefined, options).then(mapRecord, (error: unknown) => {
        if (error instanceof ApiError && error.kind === 'not_found') return null
        throw error
      }),
      teamList(options),
    ])
    const team = teams.find((t) => t.id === id)
    if (team === undefined) throw new ApiError('not_found', `No team ${id}`)
    const roster = await withTeamSplits(players.get(id) ?? [], season, id, options)
    roster.sort((a, b) => b.games * b.minutes - a.games * a.minutes)
    return { season, label: seasonLabel(season), team, record, players: roster }
  },
  /** Season stats and rotations of two teams, for the head-to-head game simulation. */
  matchup: async (away: string, home: string, options?: RequestOptions): Promise<Matchup> => {
    // The server turns these away (422): leave them to it.
    if (!ESPN_ID.test(away) || !ESPN_ID.test(home) || away === home) throw new ApiError('server', 'Left to the server: two different team ids')
    // Rosters only add today's injuries; the simulation works without them.
    const overviews = Promise.allSettled([teamOverview(away, options), teamOverview(home, options)])
    const [stats, players, { teams }, table] = await Promise.all([
      espnJSON(`${STATISTICS}/byteam`, { limit: 50, seasontype: 2 }, options).then((raw) => {
        const stats = mapTeamSeasonStats(raw)
        if (!stats.size) throw new ApiError('server', 'ESPN team stats were empty')
        return stats
      }),
      playersByTeam(null, options),
      teamList(options),
      standings(options),
    ])
    const rosters = new Map<string, RosterPlayer[]>()
    for (const [i, overview] of (await overviews).entries()) {
      if (overview.status === 'fulfilled') rosters.set([away, home][i]!, overview.value.roster)
    }
    return buildMatchup(away, home, teams, stats, players, table, rosters)
  },
  /** Records, team ratings and the rest of the schedule, for the playoff odds (the page runs the simulation). */
  seasonSim: async (options?: RequestOptions): Promise<SeasonSimInput> => {
    const current = currentSeason(leagueToday())
    const [calendar, table, margins, groups] = await Promise.allSettled([
      espn.calendar(options),
      standings(options),
      standings(options, current - 1).then(pointMargins),
      divisions(options),
    ])
    if (calendar.status === 'rejected') throw calendar.reason
    if (table.status === 'rejected') throw table.reason
    const months = [...new Set(calendar.value.dates.map((day) => day.slice(0, 6)))].sort()
    const games = await seasonGames(months, options?.fresh ?? false)
    // Last season only sharpens early-season ratings, and without divisions the tiebreakers skip
    // the division steps: never fail without either.
    const last = margins.status === 'fulfilled' ? margins.value : new Map<string, number>()
    const byTeam = groups.status === 'fulfilled' ? groups.value : new Map<string, string>()
    return buildSeasonInput(table.value, games, new Date(), last, byTeam)
  },
  news: async (options?: RequestOptions): Promise<NewsStory[]> => {
    const stories = mapNews(await espnJSON(`${ESPN_SITE}/news`, { limit: 50 }, options)) // the most it sends
    if (stories === null) throw new ApiError('server', 'ESPN news had no list of articles')
    return stories
  },
  /** One story, also when it has left the list. The answer holds its full text too, which is ESPN's to show. */
  story: async (id: string, options?: RequestOptions): Promise<NewsStory> => {
    const [story] = mapNews({ articles: dig(await espnJSON(`${ESPN_STORIES}/${id}`, undefined, options), 'headlines') }) ?? []
    if (!story) throw new ApiError('not_found', 'Not an NBA story')
    return story
  },
  /** The league's latest trades, signings and waivers. */
  moves: async (options?: RequestOptions): Promise<Move[]> => {
    const moves = mapMoves(await espnJSON(`${ESPN_SITE}/transactions`, { limit: 100 }, options))
    if (moves === null) throw new ApiError('server', 'ESPN transactions had no list')
    return moves
  },
  /** Last season replayed through the model: built once a season, then kept on this device. */
  backtest: async (options?: RequestOptions): Promise<Backtest> => {
    const season = currentSeason(leagueToday()) - 1
    const saved = readSaved<Backtest>('backtest', String(season))
    if (saved) return saved.data
    const [table, before, groups] = await Promise.all([standings(options), standings(options, season - 1), divisions(options)])
    const result = await seasonsRunner().backtest({ season, standings: table, lastSeason: pointMargins(before), divisions: groups, now: Date.now() })
    writeSaved('backtest', String(season), result, 1)
    return result
  },
}
