import type { GameSummary } from '@/api/types'
import { dateFormatter, dayInZone, LEAGUE_TZ } from '@/lib/dates'

export interface ScheduleMonth {
  /** YYYYMM in league time, or 'tbd' for games without a date. */
  key: string
  label: string
  games: GameSummary[]
}

/** A season's games by month in league time (as the rows' dates are), soonest first; undated games last. */
export function monthsOf(games: GameSummary[]): ScheduleMonth[] {
  const monthFmt = dateFormatter(undefined, { month: 'long', year: 'numeric', timeZone: LEAGUE_TZ })
  const dated = games.filter((g) => g.date).sort((a, b) => a.date!.localeCompare(b.date!))
  const months: ScheduleMonth[] = []
  for (const game of dated) {
    const start = new Date(game.date!)
    const key = dayInZone(start, LEAGUE_TZ).slice(0, 6)
    if (months.at(-1)?.key !== key) months.push({ key, label: monthFmt.format(start), games: [] })
    months.at(-1)!.games.push(game)
  }
  const undated = games.filter((g) => !g.date)
  if (undated.length) months.push({ key: 'tbd', label: 'Date to be set', games: undated })
  return months
}

/** Ways to add a calendar feed: subscribe in Apple's or Google's calendar, or download the file. */
export function calendarLinks(feedUrl: string): { apple: string; google: string; file: string } {
  const apple = feedUrl.replace(/^https?:/, 'webcal:')
  return { apple, google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(apple)}`, file: feedUrl }
}
