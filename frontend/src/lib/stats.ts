import type { BoxPlayer, PlayerGame, StatLine, TeamBox, TeamGameStats, TeamSeasonStats } from '@/api/types'

type Num = number | null | undefined

const DASH = '–'

// ------------------------------------------------------------------ formatting

/** Shooting percentage on a 0-100 scale; null when there were no attempts. */
export function pct(made: Num, attempted: Num): number | null {
  if (made == null || attempted == null || attempted <= 0) return null
  return (made / attempted) * 100
}

export function fmtNum(value: Num, digits = 1): string {
  return value == null || !Number.isFinite(value) ? DASH : value.toFixed(digits)
}

export const fmtPct = fmtNum

export function fmtInt(value: Num): string {
  return value == null || !Number.isFinite(value) ? DASH : String(Math.round(value))
}

export function fmtMadeAttempted(made: Num, attempted: Num): string {
  return made == null || attempted == null ? DASH : `${made}-${attempted}`
}

export function fmtPlusMinus(value: Num): string {
  if (value == null) return DASH
  return value > 0 ? `+${value}` : String(value)
}

// ------------------------------------------------------------------ box scores

const n = (value: Num) => value ?? 0

/**
 * John Hollinger's Game Score: a single-number summary of a box score line,
 * on roughly the same scale as points (10 average, 40+ outstanding).
 */
export function gameScore(s: StatLine): number {
  const oreb = n(s.oreb)
  const dreb = s.dreb ?? Math.max(0, n(s.reb) - oreb)
  return (
    n(s.points) +
    0.4 * n(s.fgm) -
    0.7 * n(s.fga) -
    0.4 * (n(s.fta) - n(s.ftm)) +
    0.7 * oreb +
    0.3 * dreb +
    n(s.stl) +
    0.7 * n(s.ast) +
    0.7 * n(s.blk) -
    0.4 * n(s.pf) -
    n(s.tov)
  )
}

export interface Performer {
  player: BoxPlayer
  stats: StatLine
  score: number
}

/** Best lines on a team by Game Score (ties broken by points). */
export function topPerformers(box: TeamBox, count = 2): Performer[] {
  return box.players
    .filter((p): p is BoxPlayer & { stats: StatLine } => !p.didNotPlay && p.stats !== null)
    .map((player) => ({ player, stats: player.stats, score: gameScore(player.stats) }))
    .sort((a, b) => b.score - a.score || n(b.stats.points) - n(a.stats.points))
    .slice(0, count)
}

/** Starters first (in ESPN's listed order), then bench, then players who did not play. */
export function groupRoster(players: readonly BoxPlayer[]) {
  return {
    starters: players.filter((p) => p.starter && !p.didNotPlay),
    bench: players.filter((p) => !p.starter && !p.didNotPlay),
    inactive: players.filter((p) => p.didNotPlay),
  }
}

// ------------------------------------------------------------------ comparison

export interface ComparisonRow {
  key: string
  label: string
  away: number | null
  home: number | null
  awayText: string
  homeText: string
  /** Away side's share of the bar, 0..1 (0.5 when unknown). */
  awayShare: number
  /** Which side did better on this stat. */
  leader: 'away' | 'home' | null
  lowerIsBetter: boolean
}

function compare(
  key: string,
  label: string,
  away: number | null,
  home: number | null,
  format: (v: Num) => string,
  lowerIsBetter = false,
): ComparisonRow {
  const total = n(away) + n(home)
  const awayShare = away == null || home == null || total <= 0 ? 0.5 : away / total
  let leader: ComparisonRow['leader'] = null
  if (away != null && home != null && away !== home) {
    leader = away > home !== lowerIsBetter ? 'away' : 'home'
  }
  return { key, label, away, home, awayText: format(away), homeText: format(home), awayShare, leader, lowerIsBetter }
}

/** In-game team comparison: FG%, 3P%, REB, AST, TOV. */
export function gameComparison(away: TeamGameStats, home: TeamGameStats): ComparisonRow[] {
  return [
    compare('fg', 'FG%', pct(away.fgm, away.fga), pct(home.fgm, home.fga), (v) => fmtPct(v)),
    compare('tp', '3P%', pct(away.tpm, away.tpa), pct(home.tpm, home.tpa), (v) => fmtPct(v)),
    compare('reb', 'REB', away.reb, home.reb, fmtInt),
    compare('ast', 'AST', away.ast, home.ast, fmtInt),
    compare('tov', 'TOV', away.tov, home.tov, fmtInt, true),
  ]
}

/** Pre-game comparison of season per-game averages. */
export function seasonComparison(away: TeamSeasonStats, home: TeamSeasonStats): ComparisonRow[] {
  const one = (v: Num) => fmtNum(v)
  return [
    compare('pts', 'PPG', away.points, home.points, one),
    compare('fg', 'FG%', away.fgPct, home.fgPct, one),
    compare('tp', '3P%', away.tpPct, home.tpPct, one),
    compare('reb', 'REB', away.rebounds, home.rebounds, one),
    compare('ast', 'AST', away.assists, home.assists, one),
    compare('tov', 'TOV', away.turnovers, home.turnovers, one, true),
  ]
}

// --------------------------------------------------------------------- players

/** Trailing mean over `window` values; null until the window is full. */
export function rollingAverage(values: readonly number[], window: number): (number | null)[] {
  let sum = 0
  return values.map((value, i) => {
    sum += value
    if (i >= window) sum -= values[i - window]!
    return i >= window - 1 ? sum / window : null
  })
}

export interface TrendPoint {
  id: string
  date: string | null
  points: number
  rolling: number | null
  opponent: string
  home: boolean | null
  result: PlayerGame['result']
}

/** Points per game in chronological order, with a trailing average. */
export function pointsTrend(games: readonly PlayerGame[], window = 5): TrendPoint[] {
  const played = [...games].filter((g) => g.stats.points != null).reverse()
  const rolling = rollingAverage(
    played.map((g) => g.stats.points!),
    window,
  )
  return played.map((g, i) => ({
    id: g.id,
    date: g.date,
    points: g.stats.points!,
    rolling: rolling[i] ?? null,
    opponent: g.opponent?.abbreviation ?? '?',
    home: g.home,
    result: g.result,
  }))
}

export function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}
