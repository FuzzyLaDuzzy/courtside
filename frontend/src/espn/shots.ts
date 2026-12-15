/** Shot chart, every field-goal attempt with where it was taken from: a copy of backend/app/providers/espn/shots.py. */
import type { Shot } from '@/api/types'
import { asDict, type Dict, dicts, dig, toBool, toFloat, toInt, toStr } from './parse'

// ESPN puts each shot on a half court in feet: x across (0-50, the basket at 25) and y from the
// basket's end with the rim at about y = 1. The rim is 5.25 ft from the baseline, so the baseline
// is at y = -4.25.
export const BASELINE_Y = -4.25
export const COURT_WIDTH = 50.0
export const HALF_COURT = 47.0

// The shooter, when the box score lacks them: "Karl-Anthony Towns misses 26-foot three point jumper",
// or for a blocked shot "Bam Adebayo blocks Tyler Kolek 's 8-foot driving floating jump shot".
const SHOOTER = /^(?:.+? blocks (?<blocked>.+?) ?'s |(?<shooter>.+?) (?:makes|misses) )/

function playerNames(data: Dict): Map<string, string> {
  const names = new Map<string, string>()
  for (const group of dicts(dig(data, 'boxscore', 'players'))) {
    for (const block of dicts(group.statistics)) {
      for (const entry of dicts(block.athletes)) {
        const athlete = asDict(entry.athlete)
        const athleteId = toStr(athlete.id)
        const name = toStr(athlete.shortName) ?? toStr(athlete.displayName)
        if (athleteId && name) names.set(athleteId, name)
      }
    }
  }
  return names
}

/** Field-goal attempts in play order. Free throws have no spot on the court and are left out. */
export function mapShots(raw: unknown): Shot[] {
  const data = asDict(raw)
  const names = playerNames(data)
  const shots: Shot[] = []
  for (const play of dicts(data.plays)) {
    if (!toBool(play.shootingPlay)) continue
    const points = toInt(play.pointsAttempted) || toInt(play.scoreValue)
    const x = toFloat(dig(play, 'coordinate', 'x'))
    const y = toFloat(dig(play, 'coordinate', 'y'))
    const teamId = toStr(dig(play, 'team', 'id'))
    const playId = toStr(play.id)
    if ((points !== 2 && points !== 3) || x === null || y === null || !teamId || !playId) continue
    const depth = y - BASELINE_Y
    // Free throws and missing spots come as huge sentinel numbers; heaves can be past half court.
    if (!(x >= -2 && x <= COURT_WIDTH + 2 && depth >= -1 && depth <= 2 * HALF_COURT)) continue
    const participants = dicts(play.participants)
    const shooter = participants.length ? toStr(dig(participants[0], 'athlete', 'id')) : null
    const description = toStr(play.text)
    const named = SHOOTER.exec(description ?? '')?.groups
    shots.push({
      id: playId,
      teamId,
      playerId: shooter,
      player: names.get(shooter ?? '') ?? named?.blocked ?? named?.shooter ?? null,
      x: Math.min(Math.max(x, 0), COURT_WIDTH),
      y: Math.max(depth, 0),
      made: toBool(play.scoringPlay) === true,
      points,
      period: toInt(dig(play, 'period', 'number')) ?? 0,
      clock: toStr(dig(play, 'clock', 'displayValue')) ?? '',
      description,
    })
  }
  return shots
}
