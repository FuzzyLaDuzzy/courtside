import type { RequestOptions } from '@/api/client'
import type { Calendar, Scoreboard } from '@/api/types'
import { ESPN_SITE, espnJSON } from './client'
import { mapCalendar, mapScoreboard } from './mappers'

/** The screens the app reads from ESPN itself: same requests and same results as the server's. */
export const espn = {
  scoreboard: async (date: string, options?: RequestOptions): Promise<Scoreboard> =>
    mapScoreboard(await espnJSON(`${ESPN_SITE}/scoreboard`, { dates: date }, options), date),
  // Any scoreboard carries the season's game days; today's is the one the browser most likely has.
  calendar: async (options?: RequestOptions): Promise<Calendar> => mapCalendar(await espnJSON(`${ESPN_SITE}/scoreboard`, undefined, options)),
}
