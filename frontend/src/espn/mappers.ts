/**
 * Translate raw ESPN JSON into Courtside's types: a copy of backend/app/providers/espn/mappers.py,
 * function for function. Its output must equal the server's JSON for the same ESPN answer
 * (golden.spec.ts holds both to that), so change the two together.
 *
 * Each mapper takes the decoded JSON as-is and never assumes a field exists:
 * a malformed game is skipped, a missing stat becomes null.
 */
import type { Calendar, GameState, GameStatus, GameSummary, GameTeam, Leader, Scoreboard, TeamRef } from '@/api/types'
import { asDict, asList, type Dict, dicts, dig, isDict, toBool, toColor, toDatetime, toInt, toStr, truthy } from './parse'

// -------------------------------------------------------------------------- images

const ESPN_IMAGE = /^https?:\/\/a\.espncdn\.com(\/i\/[^?#]+\.(?:png|jpe?g))$/i

export const LOGO_SIZE = 128
export const HEADSHOT_SMALL = [160, 116] as const

/** Rewrite an ESPN CDN image to its resizing endpoint (~10x smaller than the 500px originals). */
export function sizedImage(url: string | null, width: number, height?: number): string | null {
  if (!url) return null
  const match = ESPN_IMAGE.exec(url)
  if (!match) return url
  return `https://a.espncdn.com/combiner/i?img=${match[1]}&w=${width}&h=${height || width}`
}

const NO_POSITION = new Set(['NA', 'N/A', '-', '--', 'UN'])

/** ESPN position abbreviation, with its "not available" placeholders treated as missing. */
export function positionAbbr(raw: unknown): string | null {
  const text = isDict(raw) ? toStr(dig(raw, 'abbreviation')) : toStr(raw)
  return text === null || NO_POSITION.has(text.toUpperCase()) ? null : text
}

// --------------------------------------------------------------------------- teams

/** Choose the best logo from ESPN's `logos` list (prefer plain, non-scoreboard). */
export function pickLogo(logos: unknown, { dark = false } = {}): string | null {
  const candidates = dicts(logos).filter((logo) => toStr(logo.href))
  if (!candidates.length) return null

  const score = (logo: Dict): number => {
    const rel = new Set(asList(logo.rel).map(String))
    const others = [...rel].filter((r) => r !== 'dark').length
    let points = 0
    if (rel.has('dark') === dark) points += 4
    if (rel.has('default') || (rel.has('full') && others <= 1)) points += 2
    if (rel.has('scoreboard')) points -= 1
    if ([...rel].some((r) => r.startsWith('primary_logo') || r.startsWith('secondary_logo'))) points -= 3
    return points
  }

  // The first of the best, as Python's max() picks.
  let best = candidates[0]!
  for (const logo of candidates) if (score(logo) > score(best)) best = logo
  return toStr(best.href)
}

export function mapTeam(raw: unknown): TeamRef | null {
  const team = asDict(raw)
  const id = toStr(team.id)
  if (!id) return null
  const abbreviation = toStr(team.abbreviation) || toStr(team.shortDisplayName) || 'TBD'
  const name = toStr(team.name) || toStr(team.shortDisplayName) || abbreviation
  const display = toStr(team.displayName) || [toStr(team.location), name].filter(Boolean).join(' ')
  return {
    id,
    abbreviation,
    name,
    displayName: display || abbreviation,
    location: toStr(team.location),
    color: toColor(team.color),
    altColor: toColor(team.alternateColor),
    logo: sizedImage(toStr(team.logo) || pickLogo(team.logos), LOGO_SIZE),
    logoDark: sizedImage(toStr(team.logoDark) || pickLogo(team.logos, { dark: true }), LOGO_SIZE),
  }
}

// -------------------------------------------------------------------------- status

export function mapStatus(raw: unknown): GameStatus {
  const status = asDict(raw)
  const kind = asDict(status.type)
  const name = (toStr(kind.name) || '').toUpperCase()
  const upstreamState = (toStr(kind.state) || 'pre').toLowerCase()

  let state: GameState
  if (name.includes('POSTPONED')) state = 'postponed'
  else if (name.includes('CANCELED') || name.includes('CANCELLED')) state = 'canceled'
  else if (upstreamState === 'pre' || upstreamState === 'in' || upstreamState === 'post') state = upstreamState
  else state = 'pre'

  let phase: GameStatus['phase'] = null
  if (name === 'STATUS_HALFTIME') phase = 'halftime'
  else if (name === 'STATUS_END_PERIOD') phase = 'end_period'

  return {
    state,
    phase,
    period: toInt(status.period) || 0,
    clock: state === 'in' ? toStr(status.displayClock) : null,
    detail: toStr(kind.shortDetail) || toStr(kind.detail),
    completed: toBool(kind.completed) ?? false,
  }
}

// ---------------------------------------------------------------------- competitor

function recordSummary(competitor: Dict): string | null {
  // Scoreboard uses "records", game summary header uses "record".
  const own = dicts(competitor.records)
  const records = own.length ? own : dicts(competitor.record)
  for (const record of records) {
    if (record.type === 'total' || record.name === 'overall') return toStr(record.summary) || toStr(record.displayValue)
  }
  return toStr(dig(records, 0, 'summary'))
}

function linescores(competitor: Dict): number[] {
  let lines = dicts(competitor.linescores)
  if (lines.some((line) => Object.hasOwn(line, 'period'))) {
    lines = [...lines].sort((a, b) => (toInt(a.period) || 0) - (toInt(b.period) || 0))
  }
  return lines.map((line) => toInt(line.value) ?? toInt(line.displayValue) ?? 0)
}

const LEADER_LABELS: Record<string, string> = {
  points: 'PTS',
  rebounds: 'REB',
  assists: 'AST',
  pointsPerGame: 'PPG',
  reboundsPerGame: 'RPG',
  assistsPerGame: 'APG',
}

export function athleteHeadshot(athlete: Dict): string | null {
  const headshot = athlete.headshot
  return isDict(headshot) ? toStr(dig(headshot, 'href')) : toStr(headshot)
}

/** Top athlete of an ESPN leader category (`{"name": "points", "leaders": [...]}`). */
export function mapLeader(category: unknown): Leader | null {
  const name = toStr(dig(category, 'name'))
  const top = dig(category, 'leaders', 0)
  const athlete = asDict(dig(top, 'athlete'))
  const athleteId = toStr(athlete.id)
  if (!name || !athleteId) return null
  return {
    athleteId,
    name: toStr(athlete.displayName) || toStr(athlete.fullName) || '',
    shortName: toStr(athlete.shortName) || toStr(athlete.displayName) || '',
    headshot: sizedImage(athleteHeadshot(athlete), ...HEADSHOT_SMALL),
    value: toStr(dig(top, 'displayValue')) || '',
    stat: Object.hasOwn(LEADER_LABELS, name) ? LEADER_LABELS[name]! : name.toUpperCase().slice(0, 4),
  }
}

function pointsLeader(competitor: Dict): Leader | null {
  for (const category of dicts(competitor.leaders)) {
    if (category.name === 'points' || category.name === 'pointsPerGame') {
      const leader = mapLeader(category)
      if (leader) return leader
    }
  }
  return null
}

export function mapCompetitor(raw: unknown, side: string, status: GameStatus): GameTeam | null {
  const competitor = asDict(raw)
  const team = mapTeam(competitor.team)
  if (!team) return null
  const started = status.state === 'in' || status.state === 'post'
  return {
    team,
    homeAway: side === 'home' ? 'home' : 'away',
    score: started ? toInt(competitor.score) : null,
    winner: status.state === 'post' ? toBool(competitor.winner) : null,
    record: recordSummary(competitor),
    linescores: started ? linescores(competitor) : [],
    leader: pointsLeader(competitor),
  }
}

function splitSides(competitors: Dict[]): [Dict | undefined, Dict | undefined] {
  let home = competitors.find((c) => c.homeAway === 'home')
  let away = competitors.find((c) => c.homeAway === 'away')
  if (!home && !away && competitors.length === 2) {
    // ESPN lists the home team first when homeAway is missing.
    ;[home, away] = competitors
  }
  return [home, away]
}

function broadcast(competition: Dict): string | null {
  const direct = toStr(competition.broadcast)
  if (direct) return direct
  const broadcasts = dicts(competition.broadcasts)
  const national = broadcasts.filter((b) => b.market === 'national')
  const names: string[] = []
  for (const item of national.length ? national : broadcasts) {
    // Scoreboard: {"names": [...]}; game summary: {"media": {"shortName": ...}}
    const listed = asList(item.names)
    for (const name of listed.length ? listed : [dig(item, 'media', 'shortName')]) {
      const text = toStr(name)
      if (text && !names.includes(text)) names.push(text)
    }
  }
  return names.slice(0, 2).join(' · ') || null
}

// --------------------------------------------------------------------------- games

export function mapEvent(raw: unknown): GameSummary | null {
  const event = asDict(raw)
  const id = toStr(event.id)
  const competition = asDict(dig(event, 'competitions', 0))
  if (!id || !truthy(competition)) return null

  const status = mapStatus(truthy(event.status) ? event.status : competition.status)
  const [homeRaw, awayRaw] = splitSides(dicts(competition.competitors))
  const home = mapCompetitor(homeRaw, 'home', status)
  const away = mapCompetitor(awayRaw, 'away', status)
  if (!home || !away) return null
  if (status.period === 0 && (status.state === 'in' || status.state === 'post')) {
    // The game-summary header omits "period" once a game is final; the
    // line score still tells how many periods (including OT) were played.
    status.period = Math.max(home.linescores.length, away.linescores.length)
  }

  return {
    id,
    date: toDatetime(truthy(event.date) ? event.date : competition.date),
    status,
    home,
    away,
    venue: toStr(dig(competition, 'venue', 'fullName')),
    broadcast: broadcast(competition),
    note: toStr(dig(competition, 'notes', 0, 'headline')) || toStr(event.gameNote),
  }
}

/** Sort key that orders ISO times as the server orders datetimes (`…:00Z` has no fraction). */
const timeKey = (date: string) => (date.length === 20 ? `${date.slice(0, 19)}.000000Z` : date)

export function mapScoreboard(raw: unknown, date: string): Scoreboard {
  const games = asList(dig(raw, 'events'))
    .map(mapEvent)
    .filter((game): game is GameSummary => game !== null)
  // Dateless games last, then by tip-off.
  games.sort((a, b) => {
    if (a.date === null || b.date === null) return (a.date === null ? 1 : 0) - (b.date === null ? 1 : 0)
    const [x, y] = [timeKey(a.date), timeKey(b.date)]
    return x < y ? -1 : x > y ? 1 : 0
  })
  return { date, games }
}

export function mapCalendar(raw: unknown): Calendar {
  const league = asDict(dig(raw, 'leagues', 0))
  const dates: string[] = []
  for (const entry of asList(league.calendar)) {
    // Day calendars are ISO strings; some leagues use {"startDate": ...} objects.
    const stamp = isDict(entry) ? toStr(entry.startDate) : toStr(entry)
    if (stamp && stamp.length >= 10) {
      const day = stamp.slice(0, 10).replaceAll('-', '')
      if (/^\d+$/.test(day) && !dates.includes(day)) dates.push(day)
    }
  }
  const season = toStr(dig(league, 'season', 'displayName')) || toStr(dig(league, 'season', 'year'))
  return { season, dates: dates.sort() }
}
