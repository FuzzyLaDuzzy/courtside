import { buildUrl, getJSON, postJSON, type RequestOptions } from './client'
import type {
  AIStatus,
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

/** The app's only door to data. Everything goes through the Courtside API. */
export const api = {
  scoreboard: (date: string, options?: RequestOptions) => getJSON<Scoreboard>('/scoreboard', { date }, options),
  calendar: (options?: RequestOptions) => getJSON<Calendar>('/calendar', undefined, options),
  ratings: (date: string, options?: RequestOptions) => getJSON<DayRatings>('/ratings', { date }, options),
  game: (id: string, options?: RequestOptions) => getJSON<GameDetail>(path('/games', id), undefined, options),
  player: (id: string, options?: RequestOptions) => getJSON<PlayerDetail>(path('/players', id), undefined, options),
  teams: (options?: RequestOptions) => getJSON<TeamList>('/teams', undefined, options),
  team: (id: string, options?: RequestOptions) => getJSON<TeamDetail>(path('/teams', id), undefined, options),
  teamSchedule: (id: string, options?: RequestOptions) =>
    getJSON<TeamSchedule>(`${path('/teams', id)}/schedule`, undefined, options),
  /** The team's calendar feed as a full address (the API base is a full one in the Android app). */
  teamCalendarUrl: (id: string) => buildUrl(`${path('/teams', id)}/calendar.ics`),
  standings: (options?: RequestOptions) => getJSON<Standings>('/standings', undefined, options),
  leaders: (options?: RequestOptions) => getJSON<LeagueLeaders>('/leaders', undefined, options),
  search: (q: string, options?: RequestOptions) => getJSON<SearchResults>('/search', { q }, options),
  aiStatus: (options?: RequestOptions) => getJSON<AIStatus>('/ai', undefined, options),
  gameStory: (id: string, options?: RequestOptions) =>
    getJSON<GameStory>(`${path('/games', id)}/story`, undefined, { timeoutMs: 60_000, ...options }),
  ask: (body: AskRequest, options?: RequestOptions) => postJSON<AskAnswer>('/ask', body, { timeoutMs: 60_000, ...options }),
  seasonSim: (options?: RequestOptions) => getJSON<SeasonSimInput>('/sim/season', undefined, options),
  // Replaying a season means fetching it from ESPN and refitting every day: allow time on a cold server.
  backtest: (options?: RequestOptions) => getJSON<Backtest>('/sim/backtest', undefined, { timeoutMs: 90_000, ...options }),
  playerSeasons: (id: string, options?: RequestOptions) =>
    getJSON<PlayerSeasons>(`${path('/players', id)}/seasons`, undefined, options),
  teamSeason: (id: string, season: number, options?: RequestOptions) =>
    getJSON<TeamSeason>(`${path('/teams', id)}/seasons/${season}`, undefined, options),
  matchup: (away: string, home: string, options?: RequestOptions) =>
    getJSON<Matchup>('/sim/matchup', { away, home }, options),
}

export { ApiError, toApiError } from './client'
export type * from './types'
