/** Play-by-play: a copy of backend/app/providers/espn/plays.py. */
import type { Play } from '@/api/types'
import { asDict, dicts, dig, toBool, toInt, toStr } from './parse'

/** Plays in game order. Plays without text have nothing to show and are left out. */
export function mapPlays(raw: unknown): Play[] {
  const plays: Play[] = []
  let away = 0
  let home = 0
  for (const play of dicts(asDict(raw).plays)) {
    away = toInt(play.awayScore) ?? away
    home = toInt(play.homeScore) ?? home
    const text = (toStr(play.text) ?? '').split(/\s+/).filter(Boolean).join(' ') // ESPN writes "bad pass\nturnover"
    const playId = toStr(play.id)
    if (!text || !playId) continue
    plays.push({
      id: playId,
      period: toInt(dig(play, 'period', 'number')) ?? 0,
      clock: toStr(dig(play, 'clock', 'displayValue')) ?? '',
      teamId: toStr(dig(play, 'team', 'id')),
      text,
      scoring: toBool(play.scoringPlay) === true,
      awayScore: away,
      homeScore: home,
    })
  }
  return plays
}
