import type { GameState, GameSummary } from '@/api/types'

const STATE_ORDER: Record<GameState, number> = { in: 0, pre: 1, post: 2, postponed: 3, canceled: 3 }

const LIVE_POLL_MS = 30_000
const UPCOMING_POLL_MS = 5 * 60_000
const TIPOFF_WINDOW_MS = 15 * 60_000
/** A "pre" game this long past its tip-off is treated as stuck, not imminent. */
const LATE_START_MS = 3 * 60 * 60_000

export const isLive = (game: GameSummary) => game.status.state === 'in'

function tipoff(game: GameSummary): number {
  const time = game.date ? Date.parse(game.date) : Number.NaN
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

export function involvesTeam(game: GameSummary, teamIds: ReadonlySet<string>): boolean {
  return teamIds.has(game.home.team.id) || teamIds.has(game.away.team.id)
}

/** Favorites first, then live, upcoming (by tip-off), finished, postponed/canceled. */
export function sortGames(games: readonly GameSummary[], favoriteTeams: ReadonlySet<string> = new Set()) {
  return [...games].sort(
    (a, b) =>
      Number(involvesTeam(b, favoriteTeams)) - Number(involvesTeam(a, favoriteTeams)) ||
      STATE_ORDER[a.status.state] - STATE_ORDER[b.status.state] ||
      tipoff(a) - tipoff(b) ||
      a.id.localeCompare(b.id),
  )
}

/**
 * How often to refresh a day's scoreboard: every 30s while a game is live or
 * about to tip, every 5 min while games are still to come, never once all are done.
 */
export function pollInterval(games: readonly GameSummary[], now: number = Date.now()): number | null {
  if (games.some(isLive)) return LIVE_POLL_MS
  const upcoming = games.filter((g) => g.status.state === 'pre')
  if (upcoming.length === 0) return null
  const imminent = upcoming.some((g) => {
    const untilTip = tipoff(g) - now
    return untilTip <= TIPOFF_WINDOW_MS && untilTip >= -LATE_START_MS
  })
  return imminent ? LIVE_POLL_MS : UPCOMING_POLL_MS
}
