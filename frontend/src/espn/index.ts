import { ApiError, type RequestOptions } from '@/api/client'
import type { Calendar, GameDetail, Scoreboard } from '@/api/types'
import { mapGameDetail } from './boxscore'
import { ESPN_SITE, espnJSON } from './client'
import { mapCalendar, mapScoreboard } from './mappers'

/** The screens the app reads from ESPN itself: same requests and same results as the server's. */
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
}
