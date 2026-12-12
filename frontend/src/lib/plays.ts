import type { Play } from '@/api/types'

/** The quarter the play-by-play opens on: the one being played, or the last one. */
export function latestPeriod(plays: readonly Play[]): number {
  return Math.max(1, ...plays.map((p) => p.period))
}

/** Plays of one quarter (`null` for all), optionally only scoring ones, newest first. */
export function playsToShow(plays: readonly Play[], period: number | null, scoringOnly: boolean): Play[] {
  return plays.filter((p) => (period === null || p.period === period) && (!scoringOnly || p.scoring)).reverse()
}
