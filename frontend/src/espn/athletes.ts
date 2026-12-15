/**
 * Player data: a copy of backend/app/providers/espn/athletes.py. Only the injury report, which the
 * game page shows, so far; the player page's mappers come with it.
 */
import type { InjuredPlayer, TeamInjuries } from '@/api/types'
import { asDict, type Dict, dicts, dig, toStr } from './parse'

/** "Out (Groin)", or the status alone when ESPN gives no detail. */
export function injuryLabel(injury: Dict): string | null {
  const status = toStr(injury.status)
  const detail = toStr(dig(injury, 'details', 'type')) ?? toStr(injury.type)
  if (!status) return null
  return detail ? `${status} (${detail})` : status
}

/** Each team's injury report from a game summary (ESPN's report of today, not of game day). */
export function mapInjuries(raw: unknown): TeamInjuries[] {
  const report: TeamInjuries[] = []
  for (const entry of dicts(asDict(raw).injuries)) {
    const teamId = toStr(dig(entry, 'team', 'id'))
    if (!teamId) continue
    const players: InjuredPlayer[] = []
    for (const injury of dicts(entry.injuries)) {
      const athlete = asDict(injury.athlete)
      const playerId = toStr(athlete.id)
      const label = injuryLabel(injury)
      if (playerId && label) {
        players.push({ id: playerId, name: toStr(athlete.shortName) ?? toStr(athlete.displayName) ?? '', injury: label })
      }
    }
    report.push({ teamId, players })
  }
  return report
}
