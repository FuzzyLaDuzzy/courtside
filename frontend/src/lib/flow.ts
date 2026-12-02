import type { GameRating, GameSummary, Run } from '@/api/types'
import { periodLabel } from '@/lib/shots'

/** Ratings at least this high get a badge on Scores (about one game in five). */
export const BADGE_AT = 7

/** A team's position, from its own side: "up 5", "down 3", "tied". */
function lead(own: number, other: number): string {
  if (own === other) return 'tied'
  return own > other ? `up ${own - other}` : `down ${other - own}`
}

export interface RunLine {
  teamId: string
  abbreviation: string
  /** "12–2" */
  score: string
  /** "MIA 12–2 run" */
  title: string
  /** "Q3 7:41–4:05", or "Q2 0:43–Q3 8:30" across a break */
  when: string
  /** "down 5 → up 5" */
  swing: string
  ongoing: boolean
}

export function runLine(run: Run, game: Pick<GameSummary, 'home' | 'away'>): RunLine {
  const isHome = run.teamId === game.home.team.id
  const team = isHome ? game.home.team : game.away.team
  const own = (home: number, away: number) => (isHome ? [home, away] : [away, home]) as [number, number]
  const start = `${periodLabel(run.startPeriod)} ${run.startClock}`
  const end = run.endPeriod === run.startPeriod ? run.endClock : `${periodLabel(run.endPeriod)} ${run.endClock}`
  const score = `${run.points}–${run.allowed}`
  return {
    teamId: run.teamId,
    abbreviation: team.abbreviation,
    score,
    title: `${team.abbreviation} ${score} run`,
    when: run.ongoing ? `since ${start}` : `${start}–${end}`,
    swing: `${lead(...own(run.homeBefore, run.awayBefore))} → ${lead(...own(run.homeAfter, run.awayAfter))}`,
    ongoing: run.ongoing,
  }
}

export type Flair = { kind: 'rating'; label: string; score: number } | { kind: 'run'; label: string } | { kind: 'close'; label: string }

/**
 * What a game card on Scores calls out, if anything: a high rating once it's over; a run still
 * going, or a close finish coming, while it's live. Only what fits the card's own status.
 */
export function cardFlair(game: GameSummary, rating: GameRating | null | undefined): Flair | null {
  if (!rating) return null
  const state = game.status.state
  if (state === 'post' && rating.final && rating.score != null && rating.score >= BADGE_AT && rating.label) {
    return { kind: 'rating', label: rating.label, score: rating.score }
  }
  if (state === 'in' && !rating.final) {
    if (rating.currentRun) {
      const team = rating.currentRun.teamId === game.home.team.id ? game.home.team : game.away.team
      return { kind: 'run', label: `${team.abbreviation} ${rating.currentRun.points}–${rating.currentRun.allowed} run` }
    }
    if (rating.closeLate) return { kind: 'close', label: 'Close game' }
  }
  return null
}

/** The comeback in words, from the winner's lowest chance: "NY won after dropping to 6%". */
export function comebackLine(game: Pick<GameSummary, 'home' | 'away'>, rating: GameRating): string | null {
  if (rating.winnerLowest == null || rating.winnerLowest > 0.15) return null
  const winner = game.home.winner ? game.home.team : game.away.winner ? game.away.team : null
  if (!winner) return null
  return `${winner.abbreviation} won after its chances dropped to ${Math.max(1, Math.round(rating.winnerLowest * 100))}%`
}
