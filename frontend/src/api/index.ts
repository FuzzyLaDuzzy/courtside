import { getJSON, type RequestOptions } from './client'
import type {
  Calendar,
  GameDetail,
  LeagueLeaders,
  PlayerDetail,
  Scoreboard,
  SearchResults,
  Standings,
  TeamDetail,
  TeamList,
} from './types'

const path = (base: string, id: string) => `${base}/${encodeURIComponent(id)}`

/** The app's only door to data. Everything goes through the Courtside API. */
export const api = {
  scoreboard: (date: string, options?: RequestOptions) => getJSON<Scoreboard>('/scoreboard', { date }, options),
  calendar: (options?: RequestOptions) => getJSON<Calendar>('/calendar', undefined, options),
  game: (id: string, options?: RequestOptions) => getJSON<GameDetail>(path('/games', id), undefined, options),
  player: (id: string, options?: RequestOptions) => getJSON<PlayerDetail>(path('/players', id), undefined, options),
  teams: (options?: RequestOptions) => getJSON<TeamList>('/teams', undefined, options),
  team: (id: string, options?: RequestOptions) => getJSON<TeamDetail>(path('/teams', id), undefined, options),
  standings: (options?: RequestOptions) => getJSON<Standings>('/standings', undefined, options),
  leaders: (options?: RequestOptions) => getJSON<LeagueLeaders>('/leaders', undefined, options),
  search: (q: string, options?: RequestOptions) => getJSON<SearchResults>('/search', { q }, options),
}

export { ApiError, toApiError } from './client'
export type * from './types'
