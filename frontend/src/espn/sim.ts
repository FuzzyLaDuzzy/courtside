/**
 * Win probability through a game: a copy of the win-probability part of
 * backend/app/providers/espn/sim.py. The season sims' inputs stay on the server.
 */
import type { WinProbability, WinProbPoint } from '@/api/types'
import { asDict, type Dict, dicts, dig, pyFloat, pyRound, toFloat, toInt, toStr } from './parse'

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
