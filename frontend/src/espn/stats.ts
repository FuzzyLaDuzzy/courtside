/** Box score stat lines: a copy of backend/app/providers/espn/stats.py. */
import type { StatLine } from '@/api/types'
import { splitMadeAttempted, toInt } from './parse'

type Field = keyof StatLine

/** ESPN key → StatLine field, or a [made, attempted] pair for "X-Y" values. */
export const STAT_KEYS: Record<string, Field | [Field, Field]> = {
  minutes: 'minutes',
  points: 'points',
  'fieldGoalsMade-fieldGoalsAttempted': ['fgm', 'fga'],
  'threePointFieldGoalsMade-threePointFieldGoalsAttempted': ['tpm', 'tpa'],
  'freeThrowsMade-freeThrowsAttempted': ['ftm', 'fta'],
  offensiveRebounds: 'oreb',
  defensiveRebounds: 'dreb',
  rebounds: 'reb',
  totalRebounds: 'reb',
  assists: 'ast',
  steals: 'stl',
  blocks: 'blk',
  turnovers: 'tov',
  fouls: 'pf',
  plusMinus: 'plusMinus',
}

/** Every StatLine field unreported, as the server's model starts. */
export const EMPTY_STAT_LINE: StatLine = {
  minutes: null,
  points: null,
  fgm: null,
  fga: null,
  tpm: null,
  tpa: null,
  ftm: null,
  fta: null,
  oreb: null,
  dreb: null,
  reb: null,
  ast: null,
  stl: null,
  blk: null,
  tov: null,
  pf: null,
  plusMinus: null,
}

/** Pair ESPN keys with values by name, so column order never matters. */
export function statFields(keys: unknown[], values: unknown[]): Record<string, number | null> {
  const fields: Record<string, number | null> = {}
  for (let i = 0; i < Math.min(keys.length, values.length); i++) {
    const key = String(keys[i])
    if (!Object.hasOwn(STAT_KEYS, key)) continue
    const target = STAT_KEYS[key]!
    if (Array.isArray(target)) [fields[target[0]], fields[target[1]]] = splitMadeAttempted(values[i])
    else fields[target] = toInt(values[i])
  }
  return fields
}

export function statLine(keys: unknown[], values: unknown[]): StatLine | null {
  const fields = statFields(keys, values)
  if (Object.values(fields).every((v) => v === null)) return null // also when there are none
  return { ...EMPTY_STAT_LINE, ...fields }
}
