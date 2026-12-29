/**
 * Date helpers. A "day" is a league day string, YYYYMMDD, in US Eastern time
 * (how the NBA and the data provider group games).
 */

export const LEAGUE_TZ = 'America/New_York'

/** Late West Coast games end after midnight Eastern; keep that slate as "today" until 6am ET. */
const ROLLOVER_MS = 6 * 60 * 60 * 1000
const DAY_RE = /^(\d{4})(\d{2})(\d{2})$/

/**
 * Building an Intl.DateTimeFormat costs ~16x more than using one (about 0.8 ms each on a
 * mid-range phone), and screens format dozens of dates, so every formatter is made once.
 */
const formatters = new Map<string, Intl.DateTimeFormat>()

export function dateFormatter(locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale ?? ''}|${JSON.stringify(options)}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options)
    formatters.set(key, formatter)
  }
  return formatter
}

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  return dateFormatter('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
}

let localZone: string | undefined

export function localTimeZone(): string {
  localZone ??= Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  return localZone
}

/** Calendar day of an instant in a time zone, as YYYYMMDD. */
export function dayInZone(date: Date, timeZone: string): string {
  const parts = zoneFormatter(timeZone).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}${get('month')}${get('day')}`
}

export function leagueToday(now: Date = new Date()): string {
  return dayInZone(new Date(now.getTime() - ROLLOVER_MS), LEAGUE_TZ)
}

export function isDay(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DAY_RE.exec(value)
  if (!match) return false
  const [, y, m, d] = match.map(Number) as [number, number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** UTC midnight of a day; format it with timeZone: 'UTC' to get the same calendar date back. */
export function parseDay(day: string): Date {
  const match = DAY_RE.exec(day)
  if (!match) throw new RangeError(`Not a day: ${day}`)
  const [, y, m, d] = match.map(Number) as [number, number, number, number]
  return new Date(Date.UTC(y, m - 1, d))
}

export function formatDayKey(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}${m}${d}`
}

export function shiftDay(day: string, delta: number): string {
  const date = parseDay(day)
  date.setUTCDate(date.getUTCDate() + delta)
  return formatDayKey(date)
}

/** Whole days from a to b (positive when b is later). */
export function dayDiff(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000)
}

export function formatDay(day: string, options: Intl.DateTimeFormatOptions, locale?: string): string {
  return dateFormatter(locale, { ...options, timeZone: 'UTC' }).format(parseDay(day))
}

export function relativeDay(day: string, today: string): 'Today' | 'Yesterday' | 'Tomorrow' | null {
  const diff = dayDiff(today, day)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  return null
}

export function dayToInput(day: string): string {
  return `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
}

export function inputToDay(value: string): string | null {
  const day = value.replaceAll('-', '')
  return isDay(day) ? day : null
}

/** Roughly how long ago: "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(then: number, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - then) / 60_000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
}

/**
 * Tip-off in the viewer's time zone, e.g. "8:00 PM". When that local time falls
 * on a different calendar date than the league day (common outside the US),
 * the weekday is added: "Sun 1:30 AM".
 */
export function formatTipoff(
  iso: string,
  leagueDay: string,
  { timeZone, locale }: { timeZone?: string; locale?: string } = {},
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'TBD'
  const zone = timeZone ?? localTimeZone()
  const time = dateFormatter(locale, { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(date)
  if (dayInZone(date, zone) === leagueDay) return time
  const weekday = dateFormatter(locale, { weekday: 'short', timeZone: zone }).format(date)
  return `${weekday} ${time}`
}
