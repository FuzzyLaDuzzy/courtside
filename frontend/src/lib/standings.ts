import type { GameSummary } from '@/api/types'

export type Zone = 'playoff' | 'playin' | 'out'

/** Seeds 1-6 make the playoffs, 7-10 the play-in tournament. */
export function zone(seed: number | null | undefined): Zone {
  if (seed == null) return 'out'
  if (seed <= 6) return 'playoff'
  if (seed <= 10) return 'playin'
  return 'out'
}

/** ".800", "1.000", "–" */
export function fmtWinPct(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '–'
  const text = pct.toFixed(3)
  return text.startsWith('0') ? text.slice(1) : text
}

/** "–" for the leader, "0.5", "3", "14.5" */
export function fmtGamesBehind(gb: number | null | undefined): string {
  if (gb == null || !Number.isFinite(gb) || gb === 0) return '–'
  return Number.isInteger(gb) ? String(gb) : gb.toFixed(1)
}

export function streakTone(streak: string | null | undefined): 'win' | 'loss' | null {
  if (!streak) return null
  const first = streak.trim()[0]?.toUpperCase()
  return first === 'W' ? 'win' : first === 'L' ? 'loss' : null
}

export interface TeamResult {
  opponent: GameSummary['home']
  isHome: boolean
  teamScore: number | null
  opponentScore: number | null
  result: 'W' | 'L' | null
}

/** A game seen from one team's side: who they played, where, and how it went. */
export function fromTeamView(game: GameSummary, teamId: string): TeamResult {
  const isHome = game.home.team.id === teamId
  const us = isHome ? game.home : game.away
  const them = isHome ? game.away : game.home
  let result: TeamResult['result'] = null
  if (game.status.state === 'post' && us.score != null && them.score != null && us.score !== them.score) {
    result = us.score > them.score ? 'W' : 'L'
  }
  return { opponent: them, isHome, teamScore: us.score, opponentScore: them.score, result }
}
