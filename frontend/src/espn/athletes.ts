/** Player mapping (bio, season averages, game log, injuries): a copy of backend/app/providers/espn/athletes.py. */
import type { InjuredPlayer, PlayerDetail, PlayerGame, PlayerProfile, SeasonAverages, SeasonType, TeamInjuries } from '@/api/types'
import { athleteHeadshot, mapTeam, positionAbbr, sizedImage } from './mappers'
import { asDict, asList, byKeys, type Dict, dicts, dig, isDict, toDatetime, toFloat, toInt, toStr, truthy } from './parse'
import { statLine } from './stats'

export const HEADSHOT_LARGE = [520, 378] as const

/** The player page less its game log, which is a request of its own. */
export type PlayerOverview = Omit<PlayerDetail, 'games'>

const AVERAGE_FIELDS: Record<string, keyof SeasonAverages> = {
  gamesPlayed: 'gamesPlayed',
  avgMinutes: 'minutes',
  avgPoints: 'points',
  avgRebounds: 'rebounds',
  avgAssists: 'assists',
  avgSteals: 'steals',
  avgBlocks: 'blocks',
  avgTurnovers: 'turnovers',
  avgFouls: 'fouls',
  fieldGoalPct: 'fgPct',
  threePointPct: 'tpPct',
  threePointFieldGoalPct: 'tpPct',
  freeThrowPct: 'ftPct',
}

const EMPTY_AVERAGES: SeasonAverages = {
  gamesPlayed: null,
  minutes: null,
  points: null,
  rebounds: null,
  assists: null,
  steals: null,
  blocks: null,
  turnovers: null,
  fouls: null,
  fgPct: null,
  tpPct: null,
  ftPct: null,
}

// ------------------------------------------------------------------------- profile

/** "Out (Groin)", or the status alone when ESPN gives no detail. */
export function injuryLabel(injury: Dict): string | null {
  const status = toStr(injury.status)
  const detail = toStr(dig(injury, 'details', 'type')) ?? toStr(injury.type)
  if (!status) return null
  return detail ? `${status} (${detail})` : status
}

function injury(athlete: Dict): string | null {
  return injuryLabel(asDict(dig(athlete, 'injuries', 0)))
}

/** Each team's injury report from a game summary (ESPN's report of today, not of game day). */
export function mapInjuries(raw: unknown): TeamInjuries[] {
  const report: TeamInjuries[] = []
  for (const entry of dicts(asDict(raw).injuries)) {
    const teamId = toStr(dig(entry, 'team', 'id'))
    if (!teamId) continue
    const players: InjuredPlayer[] = []
    for (const injury of dicts(entry.injuries)) {
      const athlete = asDict(injury.athlete)
      const playerId = toStr(athlete.id)
      const label = injuryLabel(injury)
      if (playerId && label) {
        players.push({ id: playerId, name: toStr(athlete.shortName) ?? toStr(athlete.displayName) ?? '', injury: label })
      }
    }
    report.push({ teamId, players })
  }
  return report
}

export function mapProfile(raw: unknown): PlayerProfile | null {
  const inner = asDict(dig(raw, 'athlete'))
  const athlete = truthy(inner) ? inner : asDict(raw)
  const id = toStr(athlete.id)
  if (!id) return null
  const position = asDict(athlete.position)
  const college = athlete.college
  return {
    id,
    name: toStr(athlete.displayName) ?? toStr(athlete.fullName) ?? 'Unknown player',
    firstName: toStr(athlete.firstName),
    lastName: toStr(athlete.lastName),
    jersey: toStr(athlete.jersey) ?? toStr(athlete.displayJersey),
    position: toStr(position.displayName) ?? toStr(position.name),
    positionAbbr: positionAbbr(position),
    headshot: sizedImage(athleteHeadshot(athlete), ...HEADSHOT_LARGE),
    team: mapTeam(athlete.team),
    height: toStr(athlete.displayHeight),
    weight: toStr(athlete.displayWeight),
    age: toInt(athlete.age),
    birthDate: toStr(athlete.displayDOB),
    birthPlace: toStr(athlete.displayBirthPlace),
    college: isDict(college) ? toStr(dig(college, 'name')) : toStr(college),
    draft: toStr(athlete.displayDraft),
    experience: toStr(athlete.displayExperience),
    status: toStr(dig(athlete, 'status', 'name')),
    injury: injury(athlete),
  }
}

function averages(names: unknown[], values: unknown[]): SeasonAverages | null {
  const fields: Partial<SeasonAverages> = {}
  for (let i = 0; i < Math.min(names.length, values.length); i++) {
    const name = names[i]
    // Python looks up str(name): only text can equal a key. A later name for a field wins.
    const field = typeof name === 'string' && Object.hasOwn(AVERAGE_FIELDS, name) ? AVERAGE_FIELDS[name]! : null
    if (field) fields[field] = field === 'gamesPlayed' ? toInt(values[i]) : toFloat(values[i])
  }
  if (!Object.values(fields).some((v) => v !== null)) return null
  return { ...EMPTY_AVERAGES, ...fields }
}

export function mapOverview(athleteRaw: unknown, overviewRaw: unknown): PlayerOverview | null {
  const profile = mapProfile(athleteRaw)
  if (profile === null) return null

  const statistics = asDict(dig(overviewRaw, 'statistics'))
  const names = asList(statistics.names)
  const splits = dicts(statistics.splits)
  const careerSplit = splits.find((s) => toStr(s.displayName) === 'Career')
  const seasonSplit = splits.find((s) => toStr(s.displayName) === 'Regular Season') ?? splits.find((s) => s !== careerSplit)

  return {
    profile,
    season: toStr(dig(athleteRaw, 'season', 'displayName')) ?? toStr(dig(athleteRaw, 'season', 'year')),
    // `if split` in Python: an empty split counts as none.
    averages: truthy(seasonSplit) ? averages(names, asList(dig(seasonSplit, 'stats'))) : null,
    career: truthy(careerSplit) ? averages(names, asList(dig(careerSplit, 'stats'))) : null,
  }
}

// ------------------------------------------------------------------------ game log

function seasonType(displayName: string | null): SeasonType {
  const name = (displayName ?? '').toLowerCase()
  if (name.includes('preseason')) return 'preseason'
  if (name.includes('postseason') || name.includes('playoff')) return 'postseason'
  if (name.includes('regular')) return 'regular'
  return 'other'
}

function game(eventId: string, details: Dict, keys: unknown[], values: unknown[], kind: SeasonType): PlayerGame | null {
  const stats = statLine(keys, values)
  if (stats === null) return null
  const teamId = toStr(dig(details, 'team', 'id'))
  const homeId = toStr(details.homeTeamId)
  const [homeScore, awayScore] = [toInt(details.homeTeamScore), toInt(details.awayTeamScore)]
  const atVs = toStr(details.atVs)
  const home = teamId && homeId ? teamId === homeId : atVs ? atVs === 'vs' : null
  const result = toStr(details.gameResult)
  return {
    id: eventId,
    date: toDatetime(details.gameDate),
    opponent: mapTeam(details.opponent),
    home,
    result: result === 'W' || result === 'L' || result === 'T' ? result : null,
    teamScore: home ? homeScore : home !== null ? awayScore : null,
    opponentScore: home ? awayScore : home !== null ? homeScore : null,
    seasonType: kind,
    note: toStr(details.eventNote),
    stats,
  }
}

/** Games of the current season, newest first. Preseason only when nothing else exists. */
export function mapGamelog(raw: unknown): PlayerGame[] {
  const data = asDict(raw)
  const keys = asList(data.names)
  const details = asDict(data.events)
  const games: PlayerGame[] = []
  const seen = new Set<string>()

  for (const season of dicts(data.seasonTypes)) {
    const kind = seasonType(toStr(season.displayName))
    for (const category of dicts(season.categories)) {
      for (const row of dicts(category.events)) {
        const eventId = toStr(row.eventId)
        if (!eventId || seen.has(eventId)) continue
        const event = asDict(Object.hasOwn(details, eventId) ? details[eventId] : null)
        const mapped = game(eventId, event, keys, asList(row.stats), kind)
        if (mapped) {
          seen.add(eventId)
          games.push(mapped)
        }
      }
    }
  }

  const real = games.filter((g) => g.seasonType !== 'preseason')
  const chosen = real.length ? real : games
  // Python sorts by (has a date, date) with reverse=True: dated games newest first, then undated,
  // and equal keys keep their order. Text order is time order for toDatetime's fixed UTC form.
  const oldestFirst = byKeys((g: PlayerGame) => [g.date === null ? 0 : 1, g.date ?? ''])
  return chosen.sort((a, b) => oldestFirst(b, a))
}
