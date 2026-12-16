/**
 * The whole game page from ESPN's game summary (`/summary?event={id}`): a copy of
 * backend/app/providers/espn/boxscore.py. golden.spec.ts holds its output to the server's.
 */
import type { BoxPlayer, GameDetail, StatLine, TeamBox, TeamGameStats, TeamLeaders, TeamSeasonStats } from '@/api/types'
import { mapInjuries } from './athletes'
import { mapFlow } from './flow'
import { athleteHeadshot, HEADSHOT_SMALL, mapEvent, mapLeader, positionAbbr, sizedImage } from './mappers'
import { asDict, asList, type Dict, dicts, dig, toBool, toFloat, toInt, toStr } from './parse'
import { mapPlays } from './plays'
import { mapSeasonSeries } from './series'
import { mapShots } from './shots'
import { mapWinProbability } from './sim'
import { EMPTY_STAT_LINE, statFields, statLine } from './stats'

// Team box score statistics (by ESPN "name") beyond the shared stat keys.
const TEAM_EXTRA: Record<string, keyof TeamGameStats> = {
  totalTurnovers: 'tov', // includes team turnovers; preferred over "turnovers"
  pointsInPaint: 'pointsInPaint',
  fastBreakPoints: 'fastBreakPoints',
  turnoverPoints: 'pointsOffTurnovers',
  largestLead: 'largestLead',
}

const TEAM_SEASON: Record<string, keyof TeamSeasonStats> = {
  avgPoints: 'points',
  avgPointsAgainst: 'pointsAgainst',
  fieldGoalPct: 'fgPct',
  threePointFieldGoalPct: 'tpPct',
  avgRebounds: 'rebounds',
  avgAssists: 'assists',
  avgSteals: 'steals',
  avgBlocks: 'blocks',
  avgTotalTurnovers: 'turnovers',
}

function boxPlayer(row: Dict, keys: unknown[]): BoxPlayer | null {
  const athlete = asDict(row.athlete)
  const athleteId = toStr(athlete.id)
  if (!athleteId) return null
  const values = asList(row.stats)
  const didNotPlay = toBool(row.didNotPlay) === true || !values.length
  return {
    id: athleteId,
    name: toStr(athlete.displayName) ?? toStr(athlete.shortName) ?? '',
    shortName: toStr(athlete.shortName) ?? toStr(athlete.displayName) ?? '',
    jersey: toStr(athlete.jersey),
    position: positionAbbr(athlete.position),
    headshot: sizedImage(athleteHeadshot(athlete), ...HEADSHOT_SMALL),
    starter: toBool(row.starter) === true,
    didNotPlay,
    // ESPN fills "reason" for everyone; it only means something for DNPs.
    reason: didNotPlay ? toStr(row.reason) : null,
    ejected: toBool(row.ejected) === true,
    stats: didNotPlay ? null : statLine(keys, values),
  }
}

function players(group: Dict): [BoxPlayer[], StatLine | null] {
  const statistics = asDict(dig(group, 'statistics', 0))
  const keys = asList(statistics.keys)
  const rows = dicts(statistics.athletes)
    .map((row) => boxPlayer(row, keys))
    .filter((p) => p !== null)
  return [rows, statLine(keys, asList(statistics.totals))]
}

function teamStats(statistics: Dict[]): [TeamGameStats | null, TeamSeasonStats | null] {
  const byName = new Map<string | null, unknown>(statistics.map((s) => [toStr(s.name), s.displayValue]))
  if (byName.has('fieldGoalsMade-fieldGoalsAttempted')) {
    const fields: Record<string, number | null> = statFields([...byName.keys()], [...byName.values()])
    for (const [name, field] of Object.entries(TEAM_EXTRA)) {
      const value = toInt(byName.get(name))
      if (value !== null) fields[field] = value
    }
    return [{ ...EMPTY_STAT_LINE, pointsInPaint: null, fastBreakPoints: null, pointsOffTurnovers: null, largestLead: null, ...fields }, null]
  }
  if (byName.has('avgPoints')) {
    const season = Object.fromEntries(Object.entries(TEAM_SEASON).map(([name, field]) => [field, toFloat(byName.get(name))]))
    return [null, { ...season, streak: toStr(byName.get('streak')), lastTen: toStr(byName.get('Last Ten Games')) } as TeamSeasonStats]
  }
  return [null, null]
}

export function mapGameDetail(raw: unknown): GameDetail | null {
  const data = asDict(raw)
  const game = mapEvent(data.header)
  if (game === null) return null

  if (game.venue === null) game.venue = toStr(dig(data, 'gameInfo', 'venue', 'fullName'))
  const attendance = toInt(dig(data, 'gameInfo', 'attendance'))

  const boxes = new Map<string, TeamBox>()
  const boxFor = (teamId: string): TeamBox => {
    if (!boxes.has(teamId)) boxes.set(teamId, { teamId, players: [], totals: null, stats: null, season: null })
    return boxes.get(teamId)!
  }

  for (const entry of dicts(dig(data, 'boxscore', 'teams'))) {
    const teamId = toStr(dig(entry, 'team', 'id'))
    if (teamId) {
      const box = boxFor(teamId)
      ;[box.stats, box.season] = teamStats(dicts(entry.statistics))
    }
  }

  for (const group of dicts(dig(data, 'boxscore', 'players'))) {
    const teamId = toStr(dig(group, 'team', 'id'))
    if (teamId) {
      const box = boxFor(teamId)
      ;[box.players, box.totals] = players(group)
    }
  }

  const leaders: TeamLeaders[] = []
  for (const entry of dicts(data.leaders)) {
    const teamId = toStr(dig(entry, 'team', 'id'))
    if (!teamId) continue
    const found = dicts(entry.leaders)
      .map(mapLeader)
      .filter((leader) => leader !== null)
    leaders.push({ teamId, leaders: found })
  }

  const [rating, runs] = mapFlow(data, game)
  const rank = new Map([game.away.team.id, game.home.team.id].map((teamId, i) => [teamId, i]))
  const awayThenHome = <T extends { teamId: string }>(items: T[]) =>
    items.filter((item) => rank.has(item.teamId)).sort((a, b) => rank.get(a.teamId)! - rank.get(b.teamId)!)
  return {
    game,
    attendance: attendance || null,
    teams: awayThenHome([...boxes.values()]),
    leaders: awayThenHome(leaders),
    winProbability: mapWinProbability(data),
    shots: mapShots(data),
    rating,
    runs,
    plays: mapPlays(data),
    injuries: awayThenHome(mapInjuries(data)),
    series: mapSeasonSeries(data),
  }
}
