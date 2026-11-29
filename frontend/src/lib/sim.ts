/** Display helpers for simulation results. */

/** "100%", ">99%", "37%", "<1%", "–" (never happened in any simulation). */
export function fmtChance(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p) || p <= 0) return '–'
  if (p >= 1) return '100%'
  if (p >= 0.995) return '>99%'
  if (p < 0.005) return '<1%'
  return `${Math.round(p * 100)}%`
}

/** Change in percentage points, rounded; null when it rounds to nothing. */
export function deltaPoints(now: number, before: number): number | null {
  const change = Math.round((now - before) * 100)
  return change === 0 ? null : change
}

/** "+12", "−8" (true minus sign). */
export function fmtDelta(points: number): string {
  return points > 0 ? `+${points}` : `−${Math.abs(points)}`
}

/** "52-30" from fractional projected wins and losses. */
export function fmtRecord(wins: number, losses: number): string {
  const w = Math.round(wins)
  const total = Math.round(wins + losses)
  return `${w}-${total - w}`
}

/** "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st" */
export function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  const suffix: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' }
  return `${n}${suffix[n % 10] ?? 'th'}`
}

/** The year the current season ends (2027 during 2026-27). ESPN rolls over to the next season in July. */
export function currentSeason(today: string): number {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(4, 6))
  return month >= 7 ? year + 1 : year
}

/** "2025-26" for 2026. */
export function seasonLabel(season: number): string {
  return `${season - 1}-${String(season % 100).padStart(2, '0')}`
}
