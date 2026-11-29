import type { GameSummary } from '@/api/types'
import { formatTipoff } from './dates'

export type StatusTone = 'live' | 'final' | 'upcoming' | 'alert'

export interface StatusView {
  label: string
  tone: StatusTone
}

/** 1-4 -> Q1..Q4, 5 -> OT, 6 -> 2OT ... */
export function periodLabel(period: number): string {
  if (!Number.isFinite(period) || period <= 0) return ''
  if (period <= 4) return `Q${period}`
  const overtime = period - 4
  return overtime === 1 ? 'OT' : `${overtime}OT`
}

function hasClock(clock: string | null): clock is string {
  return !!clock && !/^0(?::00|\.0+)?$/.test(clock)
}

export function gameStatusView(
  game: Pick<GameSummary, 'status' | 'date'>,
  leagueDay: string,
  options: { timeZone?: string; locale?: string } = {},
): StatusView {
  const { status } = game
  switch (status.state) {
    case 'in': {
      if (status.phase === 'halftime') return { label: 'Half', tone: 'live' }
      const period = periodLabel(status.period)
      if (status.phase === 'end_period') return { label: period ? `End ${period}` : 'Live', tone: 'live' }
      if (!period) return { label: 'Live', tone: 'live' }
      return { label: hasClock(status.clock) ? `${period} ${status.clock}` : period, tone: 'live' }
    }
    case 'post':
      return { label: status.period > 4 ? `Final/${periodLabel(status.period)}` : 'Final', tone: 'final' }
    case 'postponed':
      return { label: 'Postponed', tone: 'alert' }
    case 'canceled':
      return { label: 'Canceled', tone: 'alert' }
    default:
      return { label: game.date ? formatTipoff(game.date, leagueDay, options) : 'TBD', tone: 'upcoming' }
  }
}
