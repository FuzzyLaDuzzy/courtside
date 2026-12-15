/**
 * The team list, the team page (info + roster + schedule), standings and search: a copy of
 * backend/app/providers/espn/teams.py, function for function. map_divisions comes with the season
 * sim in step 5. golden.spec.ts holds both copies to the same JSON.
 */
import type { ConferenceStandings, GameSummary, PlayerHit, RosterPlayer, StandingsEntry, TeamDetail, TeamRecord, TeamRef } from '@/api/types'
import { athleteHeadshot, HEADSHOT_SMALL, mapEvent, mapTeam, positionAbbr, sizedImage } from './mappers'
import { asDict, asList, byKeys, type Dict, dicts, dig, isDict, toBool, toFloat, toInt, toStr, truthy } from './parse'
import { rank } from './standingsCalc'

/** The team page less its games, which come from the schedule. */
export type TeamOverview = Omit<TeamDetail, 'lastGames' | 'nextGames'>

// ---------------------------------------------------------------------- team list

export function mapTeamList(raw: unknown): TeamRef[] {
  const teams: TeamRef[] = []
  for (const league of dicts(dig(raw, 'sports', 0, 'leagues'))) {
    for (const item of dicts(league.teams)) {
      const team = asDict(item.team)
      const entry = truthy(team) ? team : item
      if ((toBool(entry.isAllStar) ?? false) || toBool(entry.isActive) === false) continue
      const ref = mapTeam(entry)
      if (ref && teams.every((t) => t.id !== ref.id)) teams.push(ref)
    }
  }
  return teams.sort(byKeys((t) => [t.displayName]))
}

// ---------------------------------------------------------------------- team page

function record(team: Dict): TeamRecord {
  const byType = new Map<string | null, Dict>()
  for (const item of dicts(dig(team, 'record', 'items'))) byType.set(toStr(item.type), item)
  const total = asDict(byType.get('total'))
  const stats = new Map<string | null, unknown>()
  for (const stat of dicts(total.stats)) stats.set(toStr(stat.name), stat.value)
  return {
    overall: toStr(total.summary),
    home: toStr(dig(byType.get('home'), 'summary')),
    road: toStr(dig(byType.get('road'), 'summary')),
    wins: toInt(stats.get('wins')),
    losses: toInt(stats.get('losses')),
  }
}

function rosterPlayer(raw: Dict): RosterPlayer | null {
  const id = toStr(raw.id)
  if (!id) return null
  const injury = asDict(dig(raw, 'injuries', 0))
  return {
    id,
    name: toStr(raw.displayName) ?? toStr(raw.fullName) ?? '',
    jersey: toStr(raw.jersey),
    position: positionAbbr(raw.position),
    positionName: toStr(dig(raw, 'position', 'displayName')),
    headshot: sizedImage(athleteHeadshot(raw), ...HEADSHOT_SMALL),
    height: toStr(raw.displayHeight),
    weight: toStr(raw.displayWeight),
    age: toInt(raw.age),
    experience: toInt(dig(raw, 'experience', 'years')),
    injury: toStr(injury.status),
  }
}

function roster(raw: unknown): RosterPlayer[] {
  let athletes = asList(dig(raw, 'athletes'))
  // Older responses group athletes by position: [{"position": ..., "items": [...]}]
  if (athletes.length && athletes.every((a) => isDict(a) && Object.hasOwn(a, 'items'))) {
    athletes = athletes.flatMap((group) => asList((group as Dict).items))
  }
  const players = dicts(athletes).flatMap((a) => rosterPlayer(a) ?? [])
  return players.sort(byKeys((p) => [p.name.split(' ').at(-1)!, p.name]))
}

function coach(raw: unknown): string | null {
  const head = asDict(dig(raw, 'coach', 0))
  return [toStr(head.firstName), toStr(head.lastName)].filter(Boolean).join(' ') || null
}

export function mapTeamOverview(teamRaw: unknown, rosterRaw: unknown): TeamOverview | null {
  const inner = asDict(dig(teamRaw, 'team'))
  const teamData = truthy(inner) ? inner : asDict(teamRaw)
  const team = mapTeam(teamData)
  if (team === null) return null
  return {
    team,
    record: record(teamData),
    // The roster's line first: the team address gets some wrong ("5th in Eastern Conference Division").
    standing: toStr(dig(rosterRaw, 'team', 'standingSummary')) || toStr(teamData.standingSummary),
    venue: toStr(dig(teamData, 'franchise', 'venue', 'fullName')),
    coach: coach(rosterRaw),
    roster: roster(rosterRaw),
  }
}

/** All games from one or more schedule responses (e.g. regular season + playoffs), by date. */
export function mapSchedule(...raws: unknown[]): GameSummary[] {
  const games = new Map<string, GameSummary>() // a repeated game keeps its first place, as in a dict
  for (const raw of raws) {
    for (const event of asList(dig(raw, 'events'))) {
      const game = mapEvent(event)
      if (game) games.set(game.id, game)
    }
  }
  // ponytail: toDatetime writes one fixed UTC form, so text order is time order. Sub-second times
  // would break that; ESPN sends none. Parse the dates if it ever does.
  return [...games.values()].sort(byKeys((g) => [g.date === null ? 1 : 0, g.date ?? '']))
}

// ----------------------------------------------------------------------- standings

const STANDINGS_STATS: Record<string, string> = {
  playoffSeed: 'seed',
  wins: 'wins',
  losses: 'losses',
  streak: 'streak',
  Home: 'home',
  Road: 'road',
  'Last Ten Games': 'lastTen',
  avgPointsFor: 'pointsFor',
  avgPointsAgainst: 'pointsAgainst',
  differential: 'differential',
  clincher: 'clincher',
}
const TEXT = new Set(['streak', 'home', 'road', 'lastTen', 'clincher'])
const INT = new Set(['seed', 'wins', 'losses'])

const EMPTY_ENTRY: Omit<StandingsEntry, 'team'> = {
  seed: null,
  wins: 0,
  losses: 0,
  winPct: null,
  gamesBehind: null,
  streak: null,
  home: null,
  road: null,
  lastTen: null,
  pointsFor: null,
  pointsAgainst: null,
  differential: null,
  clincher: null,
}

function entry(raw: Dict): StandingsEntry | null {
  const team = mapTeam(raw.team)
  if (team === null) return null
  const fields: Record<string, unknown> = {}
  for (const stat of dicts(raw.stats)) {
    const name = truthy(stat.name) ? stat.name : stat.type
    // Python looks up str(name): only text can equal a key.
    const field = typeof name === 'string' && Object.hasOwn(STANDINGS_STATS, name) ? STANDINGS_STATS[name]! : null
    if (!field) continue
    if (TEXT.has(field)) fields[field] = toStr(stat.displayValue) ?? toStr(stat.summary)
    else if (INT.has(field)) fields[field] = toInt(stat.value) ?? toInt(stat.displayValue)
    else fields[field] = toFloat(stat.value) ?? toFloat(stat.displayValue)
  }
  fields.wins = fields.wins || 0
  fields.losses = fields.losses || 0
  if (fields.clincher === '-' || fields.clincher === '') fields.clincher = null
  return { ...EMPTY_ENTRY, ...fields, team } as StandingsEntry
}

function shortConference(name: string, abbreviation: string | null): string {
  return abbreviation || name.replaceAll(' Conference', '')
}

export function mapStandings(raw: unknown): [string | null, ConferenceStandings[]] {
  const conferences: ConferenceStandings[] = []
  for (const child of dicts(dig(raw, 'children'))) {
    const name = toStr(child.name) ?? 'Conference'
    const entries = dicts(dig(child, 'standings', 'entries')).flatMap((r) => entry(r) ?? [])
    conferences.push({
      id: toStr(child.id) ?? name,
      name,
      shortName: shortConference(name, toStr(child.abbreviation)),
      entries: rank(entries),
    })
  }
  // East first, then West, regardless of upstream order.
  conferences.sort(byKeys((c) => [c.shortName.toLowerCase().startsWith('e') ? 0 : 1, c.name]))
  const season = toStr(dig(raw, 'seasons', 0, 'displayName')) ?? toStr(dig(raw, 'season', 'displayName'))
  return [season, conferences]
}

// -------------------------------------------------------------------------- search

export function mapPlayerSearch(raw: unknown): PlayerHit[] {
  const hits: PlayerHit[] = []
  for (const item of dicts(dig(raw, 'items'))) {
    const type = toStr(item.type)
    if (type !== null && type !== 'player') continue
    const id = toStr(item.id)
    if (!id) continue
    const core = dig(item, 'teamRelationships', 0, 'core')
    hits.push({
      id,
      name: toStr(item.displayName) ?? toStr(item.shortName) ?? '',
      team: isDict(core) ? mapTeam(core) : null,
      position: positionAbbr(item.position),
      jersey: toStr(item.jersey),
      headshot: sizedImage(athleteHeadshot(item), ...HEADSHOT_SMALL),
      active: !(toBool(item.isRetired) ?? false),
    })
  }
  return hits
}

/** Team id to division name, from standings requested with `level=3`. */
export function mapDivisions(raw: unknown): Map<string, string> {
  const result = new Map<string, string>()
  for (const conference of dicts(dig(raw, 'children'))) {
    for (const division of dicts(conference.children)) {
      const name = toStr(division.name)
      for (const entry of dicts(dig(division, 'standings', 'entries'))) {
        const teamId = toStr(dig(entry, 'team', 'id'))
        if (name && teamId) result.set(teamId, name)
      }
    }
  }
  return result
}
