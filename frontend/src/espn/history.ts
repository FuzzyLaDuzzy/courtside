/**
 * Past seasons: a player's year-by-year averages and a team's record. A copy of
 * backend/app/providers/espn/history.py; golden.spec.ts holds both to the same JSON.
 */
import type { CareerSplit, SeasonLine, TeamRef } from '@/api/types'
import { mapTeam } from './mappers'
import { asDict, asList, dicts, dig, toFloat, toInt, toStr } from './parse'

type Field = Exclude<keyof SeasonLine, 'season' | 'label' | 'team' | 'total'>

// Made-attempted pairs ("avgFieldGoalsMade-avgFieldGoalsAttempted") are skipped: the
// percentages come in their own columns.
const FIELDS = new Map<string, Field>([
  ['gamesPlayed', 'games'],
  ['gamesStarted', 'starts'],
  ['avgMinutes', 'minutes'],
  ['avgPoints', 'points'],
  ['avgRebounds', 'rebounds'],
  ['avgAssists', 'assists'],
  ['avgSteals', 'steals'],
  ['avgBlocks', 'blocks'],
  ['avgTurnovers', 'turnovers'],
  ['fieldGoalPct', 'fgPct'],
  ['threePointFieldGoalPct', 'tpPct'],
  ['freeThrowPct', 'ftPct'],
])
const INT_FIELDS = new Set<Field>(['games', 'starts'])
// "7.1-14.7": made and attempted per game.
const PAIRS = new Map<string, [Field, Field]>([
  ['avgFieldGoalsMade-avgFieldGoalsAttempted', ['fgm', 'fga']],
  ['avgThreePointFieldGoalsMade-avgThreePointFieldGoalsAttempted', ['tpm', 'tpa']],
  ['avgFreeThrowsMade-avgFreeThrowsAttempted', ['ftm', 'fta']],
])

function line(names: string[], values: unknown[], fixed: Pick<SeasonLine, 'season' | 'label'> & Partial<SeasonLine>): SeasonLine {
  const fields: Partial<Record<Field, number | null>> = {}
  for (let i = 0; i < Math.min(names.length, values.length); i++) {
    const [name, value] = [names[i]!, values[i]]
    const field = FIELDS.get(name)
    if (field) {
      fields[field] = INT_FIELDS.has(field) ? toInt(value) : toFloat(value)
    } else if (PAIRS.has(name) && typeof value === 'string' && value.includes('-')) {
      const at = value.indexOf('-')
      const [made, attempted] = PAIRS.get(name)!
      fields[made] = toFloat(value.slice(0, at))
      fields[attempted] = toFloat(value.slice(at + 1))
    }
  }
  return {
    team: null,
    total: false,
    starts: null,
    minutes: null,
    points: null,
    rebounds: null,
    assists: null,
    steals: null,
    blocks: null,
    turnovers: null,
    fgPct: null,
    tpPct: null,
    ftPct: null,
    fgm: null,
    fga: null,
    tpm: null,
    tpa: null,
    ftm: null,
    fta: null,
    ...fixed,
    ...fields,
    games: fields.games || 0,
  }
}

/** A player's per-game averages by season, newest first, plus the career line. */
export function mapCareer(raw: unknown): CareerSplit {
  const data = asDict(raw)
  const bySlug = new Map<string, TeamRef>()
  for (const [slug, team] of Object.entries(asDict(data.teams))) {
    const ref = mapTeam(team)
    if (ref) bySlug.set(slug, ref)
  }
  const byId = new Map([...bySlug.values()].map((team) => [team.id, team]))

  const averages = dicts(data.categories).find((c) => c.name === 'averages')
  if (averages === undefined) return { seasons: [], career: null }
  const names = asList(averages.names).map((name) => toStr(name) ?? '')

  const seasons: SeasonLine[] = []
  for (const row of dicts(averages.statistics)) {
    const year = toInt(dig(row, 'season', 'year'))
    const label = toStr(dig(row, 'season', 'displayName'))
    if (!year || !label) continue
    const slug = toStr(row.teamSlug) ?? ''
    const team = bySlug.get(slug) ?? byId.get(toStr(row.teamId) ?? '') ?? null
    // A season split by a trade has one row per team, then a "2020-21 Totals" row.
    const total = team === null && slug.toLowerCase().includes('total')
    seasons.push(line(names, asList(row.stats), { season: year, label, team, total }))
  }
  seasons.sort((a, b) => b.season - a.season) // stable: a season's team rows keep their order

  const totals = asList(averages.totals)
  const career = totals.length ? line(names, totals, { season: 0, label: 'Career', total: true }) : null
  return { seasons, career }
}

/** Overall record ("53-29") from ESPN's core-API record list. */
export function mapRecord(raw: unknown): string | null {
  for (const item of dicts(dig(raw, 'items'))) {
    if (item.type === 'total' || item.name === 'overall') return toStr(item.summary)
  }
  return null
}
