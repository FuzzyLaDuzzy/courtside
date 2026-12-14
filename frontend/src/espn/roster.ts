/**
 * A team's players in a season, with traded players' numbers for that team only: a copy of
 * backend/app/sim/roster.py.
 */
import type { CareerSplit, SimPlayer } from '@/api/types'

/**
 * The player's averages with one team in one season (the league-wide feed only has the combined
 * line for a traded player). Unchanged if the career data has no such row.
 */
export function teamSplit(player: SimPlayer, career: CareerSplit, season: number, teamId: string): SimPlayer {
  const line = career.seasons.find((row) => row.season === season && !row.total && row.team !== null && row.team.id === teamId)
  if (line === undefined || !line.games) return player
  const update: Partial<Record<keyof SimPlayer, number | null>> = {
    games: line.games,
    minutes: line.minutes,
    points: line.points,
    reb: line.rebounds,
    ast: line.assists,
    stl: line.steals,
    blk: line.blocks,
    tov: line.turnovers,
    fgm: line.fgm,
    fga: line.fga,
    tpm: line.tpm,
    tpa: line.tpa,
    ftm: line.ftm,
    fta: line.fta,
  }
  return { ...player, ...Object.fromEntries(Object.entries(update).filter(([, value]) => value !== null)) }
}
