import type { CalibrationBin, SeasonOutcome, SeasonSimInput, TeamRef } from '@/api/types'
import type { SeasonOdds } from '@/sim/season'

/** What actually happened to a team. */
export type Result = 'champion' | 'finals' | 'playoffs' | 'missed'

export function resultOf(teamId: string, outcome: SeasonOutcome): Result {
  if (outcome.champion === teamId) return 'champion'
  if (outcome.finalists.includes(teamId)) return 'finals'
  if (outcome.playoffs.includes(teamId)) return 'playoffs'
  return 'missed'
}

/** Mean squared error of probability forecasts against what happened (0 is perfect; always 50% scores 0.25). */
export function brier(forecasts: number[], happened: boolean[]): number {
  if (!forecasts.length) return 0
  return forecasts.reduce((sum, p, i) => sum + (p - (happened[i] ? 1 : 0)) ** 2, 0) / forecasts.length
}

export interface CheckpointRow {
  team: TeamRef
  conference: string
  wins: number
  losses: number
  playoffs: number
  title: number
  result: Result
  /** In a top-8 spot of its conference on that date (the simple baseline). */
  inTopEight: boolean
}

export function checkpointRows(input: SeasonSimInput, odds: SeasonOdds, outcome: SeasonOutcome): CheckpointRow[] {
  const byId = new Map(odds.teams.map((t) => [t.id, t]))
  const pct = (w: number, l: number) => (w + l ? w / (w + l) : 0)
  const topEight = new Set<string>()
  for (const conference of new Set(input.teams.map((t) => t.conference))) {
    input.teams
      .filter((t) => t.conference === conference)
      .sort((a, b) => pct(b.wins, b.losses) - pct(a.wins, a.losses))
      .slice(0, 8)
      .forEach((t) => topEight.add(t.team.id))
  }
  return input.teams
    .map((t) => ({
      team: t.team,
      conference: t.conference,
      wins: t.wins,
      losses: t.losses,
      playoffs: byId.get(t.team.id)?.playoffs ?? 0,
      title: byId.get(t.team.id)?.title ?? 0,
      result: resultOf(t.team.id, outcome),
      inTopEight: topEight.has(t.team.id),
    }))
    .sort((a, b) => b.playoffs - a.playoffs || b.title - a.title)
}

export interface CheckpointSummary {
  brier: number
  /** Brier of "teams in a top-8 spot that day make it" (a yes/no forecast). */
  baselineBrier: number
  confident: { made: number; total: number } // 80% or more
  longShots: { made: number; total: number } // 20% or less
}

export function summarize(rows: CheckpointRow[]): CheckpointSummary {
  const made = rows.map((r) => r.result !== 'missed')
  const confident = rows.filter((r) => r.playoffs >= 0.8)
  const longShots = rows.filter((r) => r.playoffs <= 0.2)
  return {
    brier: brier(
      rows.map((r) => r.playoffs),
      made,
    ),
    baselineBrier: brier(
      rows.map((r) => (r.inTopEight ? 1 : 0)),
      made,
    ),
    confident: { made: confident.filter((r) => r.result !== 'missed').length, total: confident.length },
    longShots: { made: longShots.filter((r) => r.result !== 'missed').length, total: longShots.length },
  }
}

/** Calibration in one phrase: games-weighted average of (actual - predicted). */
export function calibrationVerdict(bins: CalibrationBin[]): { gap: number; text: string } {
  const games = bins.reduce((sum, b) => sum + b.games, 0)
  const gap = games ? bins.reduce((sum, b) => sum + (b.actual - b.predicted) * b.games, 0) / games : 0
  if (gap > 0.02) return { gap, text: 'a little cautious: favourites won slightly more often than it said' }
  if (gap < -0.02) return { gap, text: 'a little overconfident: favourites won slightly less often than it said' }
  return { gap, text: 'well calibrated: favourites won about as often as it said' }
}
