/** Game flow from the play-by-play, scoring runs and how exciting a game was: a copy of backend/app/providers/espn/flow.py. */
import type { GameRating, GameSummary, Run } from '@/api/types'
import { asDict, type Dict, dicts, dig, pyRound, pySum, toFloat, toInt, toStr } from './parse'
import { clockSeconds, OVERTIME_PERIOD, periodStart, REGULATION_PERIOD } from './sim'

// A run: one team outscores the other by at least 8 while the other scores at most a third as
// much (10-0, 12-2, 14-4, 16-5), within 6 minutes of game time.
export const RUN_MARGIN = 8
export const RUN_ALLOWED_SHARE = 1 / 3
export const RUN_LONGEST = 6 * 60
export const MAX_RUNS = 4

// Rating: how far the win probability swung, play by play, with the 4th quarter and overtime
// counting double (flow.py has the calibration).
export const SWING_WEIGHT = 0.36
export const LATE_PERIOD = 4
export const OVERTIME_BONUS = 0.8
export const COMEBACK_AT = 0.15 // the winner's chances dropped this low: +0.5, up to +2.5 from 0%
export const CLOSE_FINISH_BONUS = 0.4 // decided by 3 or less
export const LABELS = [
  [8.5, 'Instant classic'],
  [7.0, 'Thriller'],
  [5.0, 'Good game'],
  [3.0, 'Comfortable'],
] as const

type Side = 'home' | 'away'

/** A change in the score: who scored, how many, when, and the score after it. */
export interface Basket {
  side: Side
  points: number
  elapsed: number
  period: number
  clock: string
  home: number
  away: number
}

/** Every change in the score, in game order (a field goal and its and-one are separate). */
export function scoringPlays(raw: unknown): Basket[] {
  const baskets: Basket[] = []
  let home = 0
  let away = 0
  for (const play of dicts(asDict(raw).plays)) {
    const newHome = toInt(play.homeScore)
    const newAway = toInt(play.awayScore)
    if (newHome === null || newAway === null) continue
    const period = toInt(dig(play, 'period', 'number')) ?? 0
    const clock = toStr(dig(play, 'clock', 'displayValue')) ?? ''
    const remaining = clockSeconds(clock)
    if (period >= 1 && remaining !== null) {
      const length = period <= 4 ? REGULATION_PERIOD : OVERTIME_PERIOD
      const elapsed = pyRound(periodStart(period) + Math.max(0, length - remaining))
      const sides: [Side, number, number][] = [
        ['home', home, newHome],
        ['away', away, newAway],
      ]
      for (const [side, before, after] of sides) {
        if (after > before) baskets.push({ side, points: after - before, elapsed, period, clock, home: newHome, away: newAway })
      }
    }
    home = newHome // corrections can lower a score: follow them
    away = newAway
  }
  return baskets
}

interface Stretch {
  side: Side
  first: number // index of its first basket
  last: number
  points: number
  allowed: number
}

/** Every stretch of baskets that counts as a run: it starts and ends with the running team scoring. */
function stretches(baskets: Basket[]): Stretch[] {
  const found: Stretch[] = []
  baskets.forEach((start, first) => {
    let points = 0
    let allowed = 0
    for (let last = first; last < baskets.length; last++) {
      const basket = baskets[last]!
      if (basket.elapsed - start.elapsed > RUN_LONGEST) break
      if (basket.side === start.side) {
        points += basket.points
        if (points - allowed >= RUN_MARGIN && allowed <= points * RUN_ALLOWED_SHARE) {
          found.push({ side: start.side, first, last, points, allowed })
        }
      } else {
        allowed += basket.points
      }
    }
  })
  return found
}

function run(stretch: Stretch, baskets: Basket[], teamIds: Record<Side, string>, ongoing = false): Run {
  const start = baskets[stretch.first]!
  const end = baskets[stretch.last]!
  return {
    teamId: teamIds[stretch.side],
    points: stretch.points,
    allowed: stretch.allowed,
    startElapsed: start.elapsed,
    endElapsed: end.elapsed,
    startPeriod: start.period,
    startClock: start.clock,
    endPeriod: end.period,
    endClock: end.clock,
    homeBefore: start.home - (start.side === 'home' ? start.points : 0),
    awayBefore: start.away - (start.side === 'away' ? start.points : 0),
    homeAfter: end.home,
    awayAfter: end.away,
    ongoing,
  }
}

/** Compare as Python compares tuples. */
const byKeys = <T>(key: (item: T) => number[]) => (a: T, b: T) => {
  const [ka, kb] = [key(a), key(b)]
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!
  return 0
}

/** The biggest runs of a game that don't overlap, in game order. */
export function findRuns(baskets: Basket[], teamIds: Record<Side, string>): Run[] {
  const ranked = stretches(baskets).sort(byKeys((s) => [-(s.points - s.allowed), -s.points, s.last - s.first]))
  const chosen: Stretch[] = []
  for (const stretch of ranked) {
    if (chosen.every((other) => stretch.last < other.first || stretch.first > other.last)) {
      chosen.push(stretch)
      if (chosen.length === MAX_RUNS) break
    }
  }
  return chosen.sort((a, b) => a.first - b.first).map((s) => run(s, baskets, teamIds))
}

/** A run still going: the biggest one that ends with the latest basket. */
export function currentRun(baskets: Basket[], teamIds: Record<Side, string>): Run | null {
  if (!baskets.length) return null
  const latest = baskets.length - 1
  const going = stretches(baskets).filter((s) => s.last === latest)
  if (!going.length) return null
  const bigger = byKeys<Stretch>((s) => [s.points - s.allowed, s.points])
  const best = going.reduce((top, s) => (bigger(s, top) > 0 ? s : top)) // the first of equals, as max() keeps
  return run(best, baskets, teamIds, true)
}

/** [period, the home team's chance of winning] after each play, in game order. */
function homeChances(data: Dict): [number, number][] {
  const plays = new Map<string | null, Dict>(dicts(data.plays).map((p) => [toStr(p.id), p]))
  const order = new Map([...plays.keys()].map((playId, i) => [playId, i]))
  const at = (entry: Dict) => order.get(toStr(entry.playId)) ?? order.size
  const entries = dicts(data.winprobability).sort((a, b) => at(a) - at(b))
  const chances: [number, number][] = []
  for (const entry of entries) {
    const chance = toFloat(entry.homeWinPercentage)
    if (chance !== null) {
      const period = toInt(dig(plays.get(toStr(entry.playId)) ?? {}, 'period', 'number')) ?? 0
      chances.push([period, chance])
    }
  }
  return chances
}

export function leadChanges(baskets: Basket[]): number {
  let changes = 0
  let leader = 0
  for (const basket of baskets) {
    const now = Math.sign(basket.home - basket.away)
    if (now && leader && now !== leader) changes += 1
    if (now) leader = now
  }
  return changes
}

/**
 * How exciting a game was (0-10, once it's over), with what made it so; for a live game, whether
 * it's close late and any run still going.
 */
export function rateGame(raw: unknown, game: GameSummary, baskets: Basket[]): GameRating | null {
  const state = game.status.state
  if (state !== 'in' && state !== 'post') return null
  const teamIds = { home: game.home.team.id, away: game.away.team.id }
  const homeScore = game.home.score ?? 0
  const awayScore = game.away.score ?? 0
  const margin = Math.abs(homeScore - awayScore)
  const periods = Math.max(game.status.period, game.home.linescores.length)
  const rating: GameRating = {
    gameId: game.id,
    final: state === 'post',
    score: null,
    label: null,
    tags: [],
    leadChanges: leadChanges(baskets),
    winnerLowest: null,
    closeLate: false,
    currentRun: null,
  }

  if (state === 'in') {
    const period = game.status.period // the quarter being played (line scores can come pre-filled)
    const remaining = clockSeconds(game.status.clock)
    const late = period > 4 || (period === 4 && remaining !== null && remaining <= 300)
    rating.closeLate = late && margin <= 5
    rating.currentRun = currentRun(baskets, teamIds)
    return rating
  }

  const chances = homeChances(asDict(raw))
  if (chances.length < 2 || homeScore === awayScore) return rating
  const swing = pySum(chances.slice(1).map(([period, after], i) => Math.abs(after - chances[i]![1]) * (period >= LATE_PERIOD ? 2 : 1)))
  const homeWon = homeScore > awayScore
  const winnerChances = chances.map(([, c]) => (homeWon ? c : 1 - c))
  const winnerLowest = winnerChances.reduce((low, c) => (c < low ? c : low))
  const tags: string[] = []
  let score = swing * SWING_WEIGHT
  if (periods > 4) {
    score += OVERTIME_BONUS
    tags.push(periods === 5 ? 'Overtime' : `${periods - 4} overtimes`)
  }
  if (winnerLowest <= COMEBACK_AT) {
    score += 0.5 + (2.0 * (COMEBACK_AT - winnerLowest)) / COMEBACK_AT
    tags.push('Comeback')
  }
  if (margin <= 3) {
    score += CLOSE_FINISH_BONUS
    tags.push('Down to the wire')
  }
  if (rating.leadChanges >= 10) tags.push(`${rating.leadChanges} lead changes`)
  rating.score = pyRound(Math.min(10, score), 1)
  rating.winnerLowest = pyRound(winnerLowest, 3)
  rating.tags = tags
  rating.label = label(rating.score, margin)
  return rating
}

function label(score: number, margin: number): string {
  if (score >= 5.0 || margin > 5) {
    const found = LABELS.find(([floor]) => score >= floor)
    if (found) return found[1]
    return margin >= 15 ? 'Blowout' : 'Never in doubt'
  }
  return 'Close at the end' // little drama along the way, but it finished close
}

export function mapFlow(raw: unknown, game: GameSummary): [GameRating | null, Run[]] {
  const baskets = scoringPlays(raw)
  const teamIds = { home: game.home.team.id, away: game.away.team.id }
  const live = game.status.state === 'in'
  const runs = live || game.status.state === 'post' ? findRuns(baskets, teamIds) : []
  if (runs.length && live) {
    const latest = currentRun(baskets, teamIds)
    const last = runs.at(-1)!
    if (latest && last.endElapsed === latest.endElapsed && last.teamId === latest.teamId) last.ongoing = true
  }
  return [rateGame(raw, game, baskets), runs]
}
