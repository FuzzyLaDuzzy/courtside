import type { Shot } from '@/api/types'

/**
 * NBA half court, in feet (shots come in the same units): x across the court (0-50), y from the
 * baseline. The basket is 5.25 ft in from the baseline, in the middle.
 */
export const COURT = {
  width: 50,
  depth: 47,
  basket: { x: 25, y: 5.25 },
  rimRadius: 0.75,
  backboardY: 4,
  lane: { left: 17, right: 33, depth: 19 },
  freeThrowRadius: 6,
  restrictedRadius: 4,
  threeCorner: 22,
  threeArc: 23.75,
} as const

/** Where the straight corner three-point lines meet the arc. */
export const CORNER_THREE_DEPTH = COURT.basket.y + Math.sqrt(COURT.threeArc ** 2 - COURT.threeCorner ** 2)

export function distance(shot: Pick<Shot, 'x' | 'y'>): number {
  return Math.hypot(shot.x - COURT.basket.x, shot.y - COURT.basket.y)
}

export type Zone = 'rim' | 'paint' | 'mid' | 'corner3' | 'arc3'

export const ZONES: readonly { zone: Zone; label: string }[] = [
  { zone: 'rim', label: 'At the rim' },
  { zone: 'paint', label: 'In the paint' },
  { zone: 'mid', label: 'Mid-range' },
  { zone: 'corner3', label: 'Corner 3' },
  { zone: 'arc3', label: 'Above the break 3' },
]

/** The usual shot zones: the restricted area, the rest of the lane, other twos, and threes. */
export function zoneOf(shot: Pick<Shot, 'x' | 'y' | 'points'>): Zone {
  if (shot.points === 3) return shot.y <= CORNER_THREE_DEPTH ? 'corner3' : 'arc3'
  if (distance(shot) <= COURT.restrictedRadius + 0.5) return 'rim'
  const { lane } = COURT
  if (shot.x >= lane.left && shot.x <= lane.right && shot.y <= lane.depth) return 'paint'
  return 'mid'
}

export interface ZoneLine {
  zone: Zone
  label: string
  made: number
  attempts: number
}

export function zoneSplits(shots: readonly Shot[]): ZoneLine[] {
  return ZONES.map(({ zone, label }) => {
    const here = shots.filter((s) => zoneOf(s) === zone)
    return { zone, label, made: here.filter((s) => s.made).length, attempts: here.length }
  })
}

export function periodLabel(period: number): string {
  return period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `${period - 4}OT`
}

/** Quarter picker choices: All, Q1-Q4, and any overtimes among `periods`. */
export function periodOptions(periods: readonly number[]): { value: string; label: string }[] {
  const last = Math.max(4, ...periods)
  return [
    { value: 'all', label: 'All' },
    ...Array.from({ length: last }, (_, i) => ({ value: String(i + 1), label: periodLabel(i + 1) })),
  ]
}

/** Shots grouped by shooter, most attempts first (for the player picker). */
export function shooters(shots: readonly Shot[]): { id: string; name: string; attempts: number }[] {
  const byId = new Map<string, { id: string; name: string; attempts: number }>()
  for (const shot of shots) {
    if (!shot.playerId) continue
    const entry = byId.get(shot.playerId) ?? { id: shot.playerId, name: shot.player ?? 'Unknown', attempts: 0 }
    entry.attempts++
    byId.set(shot.playerId, entry)
  }
  return [...byId.values()].sort((a, b) => b.attempts - a.attempts || a.name.localeCompare(b.name))
}
