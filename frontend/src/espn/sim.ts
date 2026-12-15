/**
 * The season's games (for the odds and the accuracy replay), season stats (for the matchup sim and
 * past seasons) and win probability through a game: a copy of backend/app/providers/espn/sim.py.
 */
import type { SeasonGame, SimPlayer, TeamRates, WinProbability, WinProbPoint } from '@/api/types'
import { athleteHeadshot, HEADSHOT_SMALL, mapStatus, sizedImage } from './mappers'
import { asDict, type Dict, dicts, dig, pyFloat, pyRound, toDatetime, toFloat, toInt, toStr } from './parse'

/** The NBA Cup final is the one regular-season game that doesn't count in the standings. */
const CUP_FINAL = /\bcup\b.*\b(championship|final)\b/i

// -------------------------------------------------------------------------- schedule

/** Games of the given kinds (2 regular season, 3 playoffs) from a scoreboard response, optionally only those of one season (the year it ends). */
export function mapSeasonGames(raw: unknown, seasonTypes: number[] = [2], season: number | null = null): SeasonGame[] {
  const games: SeasonGame[] = []
  for (const event of dicts(dig(raw, 'events'))) {
    const type = toInt(dig(event, 'season', 'type'))
    if (type === null || !seasonTypes.includes(type)) continue
    if (season !== null && toInt(dig(event, 'season', 'year')) !== season) continue
    const competition = asDict(dig(event, 'competitions', 0))
    const note = dicts(competition.notes)
      .map((n) => toStr(n.headline) ?? '')
      .join(' ')
    if (CUP_FINAL.test(note)) continue
    const sides = new Map(dicts(competition.competitors).map((c) => [toStr(c.homeAway), c]))
    const home = asDict(sides.get('home'))
    const away = asDict(sides.get('away'))
    const homeId = toStr(dig(home, 'team', 'id'))
    const awayId = toStr(dig(away, 'team', 'id'))
    const id = toStr(event.id)
    if (!id || !homeId || !awayId) continue
    const state = mapStatus(event.status).state
    const played = state === 'in' || state === 'post'
    games.push({
      id,
      date: toDatetime(event.date),
      home: homeId,
      away: awayId,
      state,
      homeScore: played ? toInt(home.score) : null,
      awayScore: played ? toInt(away.score) : null,
    })
  }
  return games
}

// ---------------------------------------------------------------------- season stats

/** Stat names to values, as Python's dict(zip(names, values)): a later repeated name wins. */
type Labelled = Map<unknown, unknown>

/** Pair each category's values with its stat names. ESPN only names the first of a repeated category. */
function labelled(categories: Dict[], glossary: Dict[]): [string, Labelled][] {
  const namesByCategory = new Map<string, unknown[]>()
  for (const entry of glossary) {
    const names = entry.names
    const name = toStr(entry.name) ?? ''
    if (Array.isArray(names) && names.length && !namesByCategory.has(name)) namesByCategory.set(name, names)
  }
  const result: [string, Labelled][] = []
  for (const category of categories) {
    const name = toStr(category.name) ?? ''
    const values = category.values
    const labels = namesByCategory.get(name) ?? []
    if (Array.isArray(values)) {
      const pairs = new Map<unknown, unknown>()
      for (let i = 0; i < Math.min(labels.length, values.length); i++) pairs.set(labels[i], values[i])
      result.push([toStr(category.displayName) ?? name, pairs])
    }
  }
  return result
}

type RateField = keyof TeamRates
const TEAM_FIELDS: [string, RateField][] = [
  ['gamesPlayed', 'games'],
  ['avgPoints', 'points'],
  ['avgFieldGoalsMade', 'fgm'],
  ['avgFieldGoalsAttempted', 'fga'],
  ['avgThreePointFieldGoalsMade', 'tpm'],
  ['avgThreePointFieldGoalsAttempted', 'tpa'],
  ['avgFreeThrowsMade', 'ftm'],
  ['avgFreeThrowsAttempted', 'fta'],
  ['avgOffensiveRebounds', 'oreb'],
  ['avgDefensiveRebounds', 'dreb'],
  ['avgAssists', 'ast'],
  ['avgTurnovers', 'tov'],
  ['avgSteals', 'stl'],
  ['avgBlocks', 'blk'],
]

/** A TeamRates with every field the server defaults to 0. */
export const teamRates = (fields: Partial<TeamRates>): TeamRates => ({
  games: 0,
  points: 0,
  fgm: 0,
  fga: 0,
  tpm: 0,
  tpa: 0,
  ftm: 0,
  fta: 0,
  oreb: 0,
  dreb: 0,
  ast: 0,
  tov: 0,
  stl: 0,
  blk: 0,
  ...fields,
})

/** Per-game stats for every team: [the team's own, what its opponents average], by team id. */
export function mapTeamSeasonStats(raw: unknown): Map<string, [TeamRates, TeamRates]> {
  const glossary = dicts(dig(raw, 'categories'))
  const result = new Map<string, [TeamRates, TeamRates]>()
  for (const entry of dicts(dig(raw, 'teams'))) {
    const teamId = toStr(dig(entry, 'team', 'id'))
    if (!teamId) continue
    const own: Partial<TeamRates> = {}
    const opponent: Partial<TeamRates> = {}
    for (const [label, values] of labelled(dicts(entry.categories), glossary)) {
      const target = label.toLowerCase().startsWith('opponent') ? opponent : own
      for (const [stat, field] of TEAM_FIELDS) {
        const value = toFloat(values.get(stat))
        if (value !== null && !Object.hasOwn(target, field)) target[field] = value
      }
    }
    const games = Math.trunc(own.games ?? 0)
    own.games = opponent.games = games
    result.set(teamId, [teamRates(own), teamRates(opponent)])
  }
  return result
}

type PlayerField = Exclude<keyof SimPlayer, 'id' | 'name' | 'shortName' | 'position' | 'headshot' | 'injury' | 'traded' | 'left'>
const PLAYER_FIELDS: [string, PlayerField][] = [
  ['gamesPlayed', 'games'],
  ['avgMinutes', 'minutes'],
  ['avgPoints', 'points'],
  ['avgFieldGoalsMade', 'fgm'],
  ['avgFieldGoalsAttempted', 'fga'],
  ['avgThreePointFieldGoalsMade', 'tpm'],
  ['avgThreePointFieldGoalsAttempted', 'tpa'],
  ['avgFreeThrowsMade', 'ftm'],
  ['avgFreeThrowsAttempted', 'fta'],
  ['avgRebounds', 'reb'],
  ['avgAssists', 'ast'],
  ['avgSteals', 'stl'],
  ['avgBlocks', 'blk'],
  ['avgTurnovers', 'tov'],
]

/** Every player's per-game averages, grouped by team id. */
export function mapPlayerSeasonStats(raw: unknown): Map<string, SimPlayer[]> {
  const glossary = dicts(dig(raw, 'categories'))
  const byTeam = new Map<string, SimPlayer[]>()
  for (const entry of dicts(dig(raw, 'athletes'))) {
    const athlete = asDict(entry.athlete)
    const [playerId, teamId, name] = [toStr(athlete.id), toStr(athlete.teamId), toStr(athlete.displayName)]
    if (!playerId || !teamId || !name) continue
    const fields: Partial<Record<PlayerField, number>> = {}
    for (const [, values] of labelled(dicts(entry.categories), glossary)) {
      for (const [stat, field] of PLAYER_FIELDS) {
        const value = toFloat(values.get(stat))
        if (value !== null && !Object.hasOwn(fields, field)) fields[field] = value
      }
    }
    const { games = 0, ...averages } = fields
    // Every team the player suited up for that season; the stats are the combined line.
    const teams = dicts(athlete.teams)
      .map((team) => toStr(dig(team, 'id')))
      .filter((id): id is string => Boolean(id))
    const playedFor = [...new Set([...teams, teamId])]
    const player: SimPlayer = {
      id: playerId,
      name,
      shortName: toStr(athlete.shortName) ?? name,
      position: toStr(dig(athlete, 'position', 'abbreviation')),
      headshot: sizedImage(athleteHeadshot(athlete), ...HEADSHOT_SMALL),
      minutes: 0,
      points: 0,
      fgm: 0,
      fga: 0,
      tpm: 0,
      tpa: 0,
      ftm: 0,
      fta: 0,
      reb: 0,
      ast: 0,
      stl: 0,
      blk: 0,
      tov: 0,
      ...averages,
      games: Math.trunc(games),
      injury: null,
      traded: playedFor.length > 1,
      left: false,
    }
    for (const team of playedFor) {
      const listed = team === teamId ? player : { ...player, left: true }
      if (!byTeam.has(team)) byTeam.set(team, [])
      byTeam.get(team)!.push(listed)
    }
  }
  for (const players of byTeam.values()) players.sort((a, b) => b.minutes - a.minutes)
  return byTeam
}

// ------------------------------------------------------------------- win probability

export const REGULATION_PERIOD = 12 * 60
export const OVERTIME_PERIOD = 5 * 60
const MAX_POINTS = 400

/** Seconds of game time before `period` (1-based) starts. */
export function periodStart(period: number): number {
  const regulation = Math.min(period - 1, 4)
  const overtime = Math.max(period - 5, 0)
  return regulation * REGULATION_PERIOD + overtime * OVERTIME_PERIOD
}

const PY_INT = /^\s*[+-]?\d(?:_?\d)*\s*$/ // what Python's int() reads

/** ESPN game clocks: "11:44", "5:02" or, in the last minute, "45.2". */
export function clockSeconds(text: string | null): number | null {
  if (!text) return null
  const at = text.indexOf(':')
  if (at < 0) return pyFloat(text)
  const minutes = text.slice(0, at)
  const seconds = pyFloat(text.slice(at + 1))
  return PY_INT.test(minutes) && seconds !== null ? Number(minutes.trim().replaceAll('_', '')) * 60 + seconds : null
}

export function mapWinProbability(raw: unknown): WinProbability | null {
  const data = asDict(raw)
  const pregame = toFloat(dig(data, 'predictor', 'homeTeam', 'gameProjection'))
  const plays = new Map<string | null, Dict>(dicts(data.plays).map((p) => [toStr(p.id), p]))
  // The play-by-play is in game order; the win-probability list isn't always.
  const order = new Map([...plays.keys()].map((playId, index) => [playId, index]))
  const at = (entry: Dict) => order.get(toStr(entry.playId)) ?? order.size
  const entries = dicts(data.winprobability).sort((a, b) => at(a) - at(b))

  const points: WinProbPoint[] = []
  for (const entry of entries) {
    const play = plays.get(toStr(entry.playId))
    const chance = toFloat(entry.homeWinPercentage)
    if (play === undefined || chance === null) continue
    const period = toInt(dig(play, 'period', 'number')) ?? 0
    const clock = toStr(dig(play, 'clock', 'displayValue'))
    const remaining = clockSeconds(clock)
    if (period < 1 || remaining === null) continue
    const length = period <= 4 ? REGULATION_PERIOD : OVERTIME_PERIOD
    points.push({
      elapsed: pyRound(periodStart(period) + Math.max(0, length - remaining)),
      home: Math.max(0, Math.min(1, chance)),
      period,
      clock,
      homeScore: toInt(play.homeScore) ?? 0,
      awayScore: toInt(play.awayScore) ?? 0,
    })
  }
  const thinned = thin(points)
  if (!thinned.length && pregame === null) return null
  return { pregameHome: pregame === null ? null : pregame / 100, points: thinned }
}

/** Drop points that change nothing visible, keeping every score change and the ends. */
function thin(points: WinProbPoint[]): WinProbPoint[] {
  if (points.length <= 2) return points
  let kept = [points[0]!]
  for (const point of points.slice(1, -1)) {
    const last = kept.at(-1)!
    if (
      Math.abs(point.home - last.home) >= 0.005 ||
      point.homeScore !== last.homeScore ||
      point.awayScore !== last.awayScore ||
      point.period !== last.period
    ) {
      kept.push(point)
    }
  }
  kept.push(points.at(-1)!)
  if (kept.length > MAX_POINTS) {
    // very long overtime games: keep an even sample
    const step = kept.length / MAX_POINTS
    kept = [...Array.from({ length: MAX_POINTS - 1 }, (_, i) => kept[Math.trunc(i * step)]!), kept.at(-1)!]
  }
  return kept
}
