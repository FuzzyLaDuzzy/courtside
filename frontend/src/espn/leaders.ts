/** League leaders (`/apis/site/v3/sports/basketball/nba/leaders`): a copy of backend/app/providers/espn/leaders.py. */
import type { LeaderCategory, LeaderEntry, LeagueLeaders } from '@/api/types'
import { athleteHeadshot, HEADSHOT_SMALL, mapTeam, positionAbbr, sizedImage } from './mappers'
import { asDict, byKeys, type Dict, dicts, dig, pyRound, toFloat, toStr } from './parse'

/** ESPN category name → [our key, short label, title]. Order is display order; categories not listed here are ignored. */
export const CATEGORIES: Record<string, [string, string, string]> = {
  pointspergame: ['points', 'PTS', 'Points per game'],
  reboundspergame: ['rebounds', 'REB', 'Rebounds per game'],
  assistspergame: ['assists', 'AST', 'Assists per game'],
  stealspergame: ['steals', 'STL', 'Steals per game'],
  blockspergame: ['blocks', 'BLK', 'Blocks per game'],
  '3pointsmadepergame': ['threes', '3PM', 'Threes made per game'],
  fieldgoalpercentage: ['fgPct', 'FG%', 'Field goal %'],
  '3pointpct': ['tpPct', '3P%', 'Three-point %'],
  freethrowpct: ['ftPct', 'FT%', 'Free throw %'],
  doubledouble: ['doubleDoubles', 'DD', 'Double-doubles'],
  minutespergame: ['minutes', 'MIN', 'Minutes per game'],
}
export const ORDER = Object.keys(CATEGORIES)
export const PERCENT_KEYS = new Set(['fgPct', 'tpPct', 'ftPct'])

function entry(raw: Dict, rank: number, percent = false): LeaderEntry | null {
  const athlete = asDict(raw.athlete)
  const athleteId = toStr(athlete.id)
  if (!athleteId) return null
  let display = toStr(raw.displayValue) ?? ''
  let value = toFloat(raw.value) ?? toFloat(display)
  if (percent && value !== null) {
    // ESPN sends some percentages as fractions (0.625, shown as "0.6"): use 0-100.
    if (value <= 1) value *= 100
    display = pyRound(value, 1).toFixed(1) // Python's f"{value:.1f}": an exact tie goes to the even digit
  }
  return {
    rank,
    athleteId,
    name: toStr(athlete.displayName) ?? toStr(athlete.fullName) ?? '',
    shortName: toStr(athlete.shortName) ?? toStr(athlete.displayName) ?? '',
    headshot: sizedImage(athleteHeadshot(athlete), ...HEADSHOT_SMALL),
    position: positionAbbr(athlete.position),
    jersey: toStr(athlete.jersey),
    team: mapTeam(raw.team) ?? mapTeam(athlete.team),
    value,
    displayValue: display,
  }
}

export function mapLeaders(raw: unknown): LeagueLeaders {
  const categories: LeaderCategory[] = []
  for (const category of dicts(dig(raw, 'leaders', 'categories'))) {
    const name = (toStr(category.name) ?? '').toLowerCase()
    const known = Object.hasOwn(CATEGORIES, name) ? CATEGORIES[name] : undefined
    if (!known) continue
    const [key, label, title] = known
    // The rank is the place in ESPN's list, counting entries dropped for having no athlete.
    const leaders = dicts(category.leaders).flatMap((row, i) => entry(row, i + 1, PERCENT_KEYS.has(key)) ?? [])
    if (leaders.length) categories.push({ key, label, title, leaders })
  }
  const place = new Map(ORDER.map((name, i) => [CATEGORIES[name]![0], i]))
  categories.sort(byKeys((c) => [place.get(c.key)!]))
  const season = toStr(dig(raw, 'requestedSeason', 'displayName')) ?? toStr(dig(raw, 'currentSeason', 'displayName'))
  return { season, categories }
}
