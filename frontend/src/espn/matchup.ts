/** Season stats for a head-to-head game simulation: a copy of backend/app/sim/matchup.py. */
import { ApiError } from '@/api/client'
import type { Matchup, MatchupTeam, RosterPlayer, SimPlayer, Standings, TeamRates, TeamRef } from '@/api/types'
import { pyRound, pySum } from './parse'
import { teamRates } from './sim'

export const ROTATION = 13 // deepest bench the simulation uses
export const DEFAULT_HOME_COURT = 2.5 // backend/app/sim/season.py's

const AVERAGED: Exclude<keyof TeamRates, 'games'>[] = ['points', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'tov', 'stl', 'blk']

export function leagueAverage(stats: Map<string, [TeamRates, TeamRates]>): TeamRates {
  const own = [...stats.values()].map(([line]) => line).filter((line) => line.games)
  if (!own.length) return teamRates({})
  const averaged = Object.fromEntries(AVERAGED.map((name) => [name, pySum(own.map((line) => line[name])) / own.length]))
  return teamRates({ games: pyRound(pySum(own.map((line) => line.games)) / own.length), ...averaged })
}

/** Players who have actually played, most minutes first, with today's injury status. */
export function rotation(players: SimPlayer[], roster: RosterPlayer[] | null): SimPlayer[] {
  const injuries = new Map((roster ?? []).filter((p) => p.injury).map((p) => [p.id, p.injury]))
  const active = players.filter((p) => p.games > 0 && p.minutes > 0 && !p.left)
  active.sort((a, b) => b.minutes - a.minutes)
  return active.slice(0, ROTATION).map((p) => ({ ...p, injury: injuries.get(p.id) ?? null }))
}

function record(standings: Standings | null, teamId: string): string | null {
  for (const conference of standings?.conferences ?? []) {
    for (const entry of conference.entries) {
      if (entry.team.id === teamId) return `${entry.wins}-${entry.losses}`
    }
  }
  return null
}

export function buildMatchup(
  awayId: string,
  homeId: string,
  teams: TeamRef[],
  stats: Map<string, [TeamRates, TeamRates]>,
  players: Map<string, SimPlayer[]>,
  standings: Standings | null,
  rosters: Map<string, RosterPlayer[]>,
  homeCourt: number = DEFAULT_HOME_COURT,
): Matchup {
  const refs = new Map(teams.map((team) => [team.id, team]))

  function side(teamId: string): MatchupTeam {
    const team = refs.get(teamId)
    const line = stats.get(teamId)
    if (team === undefined || line === undefined) throw new ApiError('not_found', `No season stats for team ${teamId}`)
    const [offense, defense] = line
    return {
      team,
      record: record(standings, teamId),
      offense,
      defense,
      players: rotation(players.get(teamId) ?? [], rosters.get(teamId) ?? null),
    }
  }

  return { away: side(awayId), home: side(homeId), league: leagueAverage(stats), homeCourt }
}
