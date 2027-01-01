import { espn } from '@/espn'
import { ApiError, buildUrl, getJSON, postJSON, type RequestOptions } from './client'
import type {
  AIStatus,
  AlertRequest,
  AlertsStatus,
  AskAnswer,
  AskRequest,
  Backtest,
  GameStory,
  Calendar,
  DayRatings,
  GameDetail,
  LeagueLeaders,
  Matchup,
  PlayerDetail,
  PlayerSeasons,
  Scoreboard,
  SearchResults,
  SeasonSimInput,
  Standings,
  TeamDetail,
  TeamList,
  TeamSchedule,
  TeamSeason,
} from './types'

const path = (base: string, id: string) => `${base}/${encodeURIComponent(id)}`

/**
 * Ask ESPN directly, and the server only when that fails: a sleeping server can take most of a
 * minute to wake, ESPN answers in under one. "Not found" is final, and so is a cancelled request.
 */
export async function direct<T>(fromEspn: () => Promise<T>, fromServer: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await fromEspn()
  } catch (error) {
    if (signal?.aborted || (error instanceof ApiError && error.kind === 'not_found')) throw error
    return fromServer()
  }
}

/**
 * The app's only door to data. Everything a screen shows comes straight from ESPN, with the
 * Courtside API as the fallback, except the AI and the game alerts (they need the server's keys), the
 * calendar feed (calendar apps need a web address), the news, a day's recap and guess the
 * player (ESPN's alone: the server has no copy).
 */
export const api = {
  scoreboard: (date: string, options?: RequestOptions) =>
    direct(
      () => espn.scoreboard(date, options),
      () => getJSON<Scoreboard>('/scoreboard', { date }, options),
      options?.signal,
    ),
  calendar: (options?: RequestOptions) =>
    direct(
      () => espn.calendar(options),
      () => getJSON<Calendar>('/calendar', undefined, options),
      options?.signal,
    ),
  ratings: (date: string, options?: RequestOptions) =>
    direct(
      () => espn.ratings(date, options),
      () => getJSON<DayRatings>('/ratings', { date }, options),
      options?.signal,
    ),
  recap: espn.recap,
  guessPlayers: espn.guessPlayers,
  game: (id: string, options?: RequestOptions) =>
    direct(
      () => espn.game(id, options),
      () => getJSON<GameDetail>(path('/games', id), undefined, options),
      options?.signal,
    ),
  player: (id: string, options?: RequestOptions) =>
    direct(
      () => espn.player(id, options),
      () => getJSON<PlayerDetail>(path('/players', id), undefined, options),
      options?.signal,
    ),
  teams: (options?: RequestOptions) =>
    direct(
      () => espn.teams(options),
      () => getJSON<TeamList>('/teams', undefined, options),
      options?.signal,
    ),
  team: (id: string, options?: RequestOptions) =>
    direct(
      () => espn.team(id, options),
      () => getJSON<TeamDetail>(path('/teams', id), undefined, options),
      options?.signal,
    ),
  teamSchedule: (id: string, options?: RequestOptions) =>
    direct(
      () => espn.teamSchedule(id, options),
      () => getJSON<TeamSchedule>(`${path('/teams', id)}/schedule`, undefined, options),
      options?.signal,
    ),
  /** The team's calendar feed as a full address (the API base is a full one in the Android app). */
  teamCalendarUrl: (id: string) => buildUrl(`${path('/teams', id)}/calendar.ics`),
  standings: (options?: RequestOptions) =>
    direct(
      () => espn.standings(options),
      () => getJSON<Standings>('/standings', undefined, options),
      options?.signal,
    ),
  leaders: (options?: RequestOptions) =>
    direct(
      () => espn.leaders(options),
      () => getJSON<LeagueLeaders>('/leaders', undefined, options),
      options?.signal,
    ),
  search: (q: string, options?: RequestOptions) =>
    direct(
      () => espn.search(q, options),
      () => getJSON<SearchResults>('/search', { q }, options),
      options?.signal,
    ),
  news: espn.news,
  story: espn.story,
  moves: espn.moves,
  aiStatus: (options?: RequestOptions) => getJSON<AIStatus>('/ai', undefined, options),
  gameStory: (id: string, options?: RequestOptions) =>
    getJSON<GameStory>(`${path('/games', id)}/story`, undefined, { timeoutMs: 60_000, ...options }),
  ask: (body: AskRequest, options?: RequestOptions) => postJSON<AskAnswer>('/ask', body, { timeoutMs: 60_000, ...options }),
  alertsStatus: (options?: RequestOptions) => getJSON<AlertsStatus>('/alerts', undefined, options),
  setAlert: (body: AlertRequest, options?: RequestOptions) => postJSON<void>('/alerts', body, options),
  seasonSim: (options?: RequestOptions) =>
    direct(
      () => espn.seasonSim(options),
      () => getJSON<SeasonSimInput>('/sim/season', undefined, options),
      options?.signal,
    ),
  backtest: (options?: RequestOptions) =>
    direct(
      () => espn.backtest(options),
      // Replaying a season means fetching it from ESPN and refitting every day: allow time on a cold server.
      () => getJSON<Backtest>('/sim/backtest', undefined, { timeoutMs: 90_000, ...options }),
      options?.signal,
    ),
  playerSeasons: (id: string, options?: RequestOptions) =>
    direct(
      () => espn.playerSeasons(id, options),
      () => getJSON<PlayerSeasons>(`${path('/players', id)}/seasons`, undefined, options),
      options?.signal,
    ),
  teamSeason: (id: string, season: number, options?: RequestOptions) =>
    direct(
      () => espn.teamSeason(id, season, options),
      () => getJSON<TeamSeason>(`${path('/teams', id)}/seasons/${season}`, undefined, options),
      options?.signal,
    ),
  matchup: (away: string, home: string, options?: RequestOptions) =>
    direct(
      () => espn.matchup(away, home, options),
      () => getJSON<Matchup>('/sim/matchup', { away, home }, options),
      options?.signal,
    ),
}

export { ApiError, toApiError } from './client'
export type * from './types'
