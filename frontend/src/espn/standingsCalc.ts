/** Standings maths (win percentage, games behind, order): a copy of backend/app/standings_calc.py. */
import type { StandingsEntry } from '@/api/types'
import { byKeys, pyRound } from './parse'

export function winPct(wins: number, losses: number): number | null {
  const games = wins + losses
  return games ? pyRound(wins / games, 3) : null
}

/** Classic GB: half the gap in (wins - losses) to the leader. Never negative. */
export function gamesBehind(wins: number, losses: number, leaderWins: number, leaderLosses: number): number {
  return Math.max(0, (leaderWins - wins + (losses - leaderLosses)) / 2)
}

/** Order by playoff seed when every team has one, else by record; fill pct and GB (on the entries given). */
export function rank(entries: StandingsEntry[]): StandingsEntry[] {
  for (const entry of entries) entry.winPct = winPct(entry.wins, entry.losses)

  const seeded = entries.every((e) => e.seed !== null) && new Set(entries.map((e) => e.seed)).size === entries.length
  const byRecord = byKeys((e: StandingsEntry) => [-(e.winPct || 0), -e.wins, e.losses])
  const ordered = [...entries].sort(seeded ? byKeys((e) => [e.seed || 0]) : byRecord)
  if (!ordered.length) return []

  const byLead = byKeys((e: StandingsEntry) => [-(e.wins - e.losses), -e.wins])
  const leader = ordered.reduce((best, e) => (byLead(e, best) < 0 ? e : best)) // the first of equals, as min() keeps
  for (const entry of ordered) entry.gamesBehind = gamesBehind(entry.wins, entry.losses, leader.wins, leader.losses)
  return ordered
}
