/**
 * Team strength and the rest-of-season schedule, for the playoff-odds simulation: a copy of
 * backend/app/sim/season.py.
 *
 * A team's rating is its average point margin, adjusted for the opponents it played and for home
 * court (a "simple rating system"), then pulled toward average while there are few games to go on.
 * It reads as "points per game better than an average team".
 */
import type { SeasonGame, SeasonSimInput, SimGame, SimTeam, Standings } from '@/api/types'
import { pyRound, pySum, toDatetime } from './parse'

export const GAME_SD = 12 // single-game margins scatter this much around the expected margin
export const PRIOR_GAMES = 10 // every team starts as if it had played this many average games
export const DRIFT = 1 // how far a team's true level may move over the rest of the season (points)
export const DEFAULT_HOME_COURT = 2.5
/** Share of last season's per-game margin a team starts this season with. */
export const CARRYOVER = 0.6
export const HOME_COURT_PRIOR = 100 // games' worth of weight on the default home-court edge
export const REMAINING_STATES = new Set(['pre', 'in', 'postponed'])
export const GAMES_PER_SEASON = 82

export interface Ratings {
  rating: Map<string, number>
  /** Games played, for the teams that have played. */
  games: Map<string, number>
  homeCourt: number
}

const bump = (counter: Map<string, number>, key: string, by = 1) => counter.set(key, (counter.get(key) ?? 0) + by)

/** `priors`: where each team starts before any games (points per game, centred on 0). */
export function fitRatings(games: SeasonGame[], teamIds: string[], priors?: Map<string, number>, iterations = 100): Ratings {
  const ids = new Set(teamIds)
  const played = games.filter((g) => g.state === 'post' && g.homeScore !== null && g.awayScore !== null && ids.has(g.home) && ids.has(g.away))
  const prior = new Map(teamIds.map((t) => [t, 0]))
  for (const [t, v] of priors ?? []) if (ids.has(t)) prior.set(t, v)
  const count = new Map<string, number>()
  for (const g of played) {
    bump(count, g.home)
    bump(count, g.away)
  }
  const n = (t: string) => count.get(t) ?? 0
  let rating = new Map(teamIds.map((t) => [t, 0]))
  let homeCourt = DEFAULT_HOME_COURT
  if (!played.length) return { rating: prior, games: count, homeCourt }

  for (let i = 0; i < iterations; i++) {
    const residual = pySum(played.map((g) => g.homeScore! - g.awayScore! - (rating.get(g.home)! - rating.get(g.away)!)))
    homeCourt = (residual + DEFAULT_HOME_COURT * HOME_COURT_PRIOR) / (played.length + HOME_COURT_PRIOR)
    const totals = new Map(teamIds.map((t) => [t, 0]))
    for (const g of played) {
      const margin = g.homeScore! - g.awayScore! - homeCourt
      totals.set(g.home, totals.get(g.home)! + (margin + rating.get(g.away)!))
      totals.set(g.away, totals.get(g.away)! + (-margin + rating.get(g.home)!))
    }
    const updated = new Map(teamIds.map((t) => [t, n(t) ? totals.get(t)! / n(t) : 0]))
    const rated = teamIds.filter((t) => n(t))
    const center = pySum(rated.map((t) => updated.get(t)!)) / rated.length
    rating = new Map(teamIds.map((t) => [t, n(t) ? updated.get(t)! - center : 0]))
  }

  const shrunk = new Map(teamIds.map((t) => [t, (rating.get(t)! * n(t) + prior.get(t)! * PRIOR_GAMES) / (n(t) + PRIOR_GAMES)]))
  return { rating: shrunk, games: count, homeCourt }
}

/** Standard deviation of a team's true rating, given how many games we've seen. */
export function uncertainty(gamesPlayed: number): number {
  return Math.sqrt((GAME_SD * GAME_SD) / (gamesPlayed + PRIOR_GAMES) + DRIFT * DRIFT)
}

/** Each team's average point margin in a season's standings (team id to points per game). */
export function pointMargins(standings: Standings): Map<string, number> {
  const margins = new Map<string, number>()
  for (const conference of standings.conferences) {
    for (const entry of conference.entries) {
      let margin = entry.differential
      if (margin === null && entry.pointsFor !== null && entry.pointsAgainst !== null) margin = entry.pointsFor - entry.pointsAgainst
      if (margin !== null) margins.set(entry.team.id, margin)
    }
  }
  return margins
}

/** Last season's per-game margins, carried over and centred on an average team. */
export function priorsFrom(lastSeason: Map<string, number>): Map<string, number> {
  if (!lastSeason.size) return new Map()
  const mean = pySum([...lastSeason.values()]) / lastSeason.size
  return new Map([...lastSeason].map(([team, margin]) => [team, CARRYOVER * (margin - mean)]))
}

/** Python's sort by (date is None, date, id): dated games first, in time order, then by id. */
export function bySchedule(a: SeasonGame, b: SeasonGame): number {
  if ((a.date === null) !== (b.date === null)) return a.date === null ? 1 : -1
  const when = a.date !== null && b.date !== null ? Date.parse(a.date) - Date.parse(b.date) : 0
  return when || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function buildSeasonInput(
  standings: Standings,
  games: SeasonGame[],
  now: Date,
  lastSeason?: Map<string, number>,
  divisions?: Map<string, string>,
): SeasonSimInput {
  const entries = new Map(standings.conferences.flatMap((conference) => conference.entries.map((entry) => [entry.team.id, { conference, entry }] as const)))
  const teamIds = [...entries.keys()]
  const unique = new Map<string, SeasonGame>()
  for (const g of games) if (entries.has(g.home) && entries.has(g.away)) unique.set(g.id, g)
  const seasonGames = [...unique.values()].sort(bySchedule)

  const wins = new Map<string, number>()
  const losses = new Map<string, number>()
  const left = new Map<string, number>()
  const pointDiff = new Map<string, number>()
  const beat = new Map<string, number>() // "winner loser"
  const remaining: SimGame[] = []
  for (const g of seasonGames) {
    if (g.state === 'post' && g.homeScore !== null && g.awayScore !== null) {
      const [winner, loser] = g.homeScore > g.awayScore ? [g.home, g.away] : [g.away, g.home]
      bump(wins, winner)
      bump(losses, loser)
      bump(beat, `${winner} ${loser}`)
      bump(pointDiff, g.home, g.homeScore - g.awayScore)
      bump(pointDiff, g.away, g.awayScore - g.homeScore)
    } else if (REMAINING_STATES.has(g.state)) {
      remaining.push({ id: g.id, date: g.date, home: g.home, away: g.away })
      bump(left, g.home)
      bump(left, g.away)
    }
  }

  const ratings = fitRatings(seasonGames, teamIds, priorsFrom(lastSeason ?? new Map()))
  const of = (counter: Map<string, number>, team: string) => counter.get(team) ?? 0
  const teams: SimTeam[] = [...entries].map(([teamId, { conference, entry }]) => ({
    team: entry.team,
    conference: conference.shortName || conference.name,
    wins: of(wins, teamId),
    losses: of(losses, teamId),
    rating: pyRound(ratings.rating.get(teamId)!, 2),
    uncertainty: pyRound(uncertainty(of(ratings.games, teamId)), 2),
    gamesLeft: of(left, teamId),
    division: divisions?.get(teamId) ?? null,
    pointDiff: of(pointDiff, teamId),
    unscheduled: Math.max(0, GAMES_PER_SEASON - of(wins, teamId) - of(losses, teamId) - of(left, teamId)),
  }))
  return {
    season: standings.season,
    updated: toDatetime(now.toISOString())!,
    homeCourt: pyRound(ratings.homeCourt, 2),
    gameSd: GAME_SD,
    teams,
    remaining,
    headToHead: teams.map((a) => teams.map((b) => of(beat, `${a.team.id} ${b.team.id}`))),
  }
}
