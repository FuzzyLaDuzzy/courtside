import type { Standings, TeamRef } from '@/api/types'
import { type Rng, weightedIndex } from './random'

/**
 * NBA draft lottery (rules since 2019). The 14 teams that miss the playoffs get ping-pong
 * combinations by record, worst first; four picks are drawn, the rest go in reverse order
 * of record. Teams with the same record split their combinations.
 */

/** Combinations out of 1,000, worst record first. */
export const LOTTERY_CHANCES = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5] as const
export const DRAWN_PICKS = 4

export interface LotteryTeam {
  team: TeamRef
  wins: number
  losses: number
  /** Combinations out of 1,000 (fractional when a tie is split). */
  chances: number
  /** Where the team picks if no lottery ball changes anything (1 = first). */
  slot: number
}

const pct = (wins: number, losses: number) => (wins + losses ? wins / (wins + losses) : 0)

/**
 * "If the season ended today": seeds 9-15 in each conference (the 7 and 8 seeds are assumed
 * to win the play-in), worst record first.
 */
export function lotteryTeams(standings: Standings): LotteryTeam[] {
  const outside = standings.conferences.flatMap((conference) =>
    [...conference.entries]
      .sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99) || pct(b.wins, b.losses) - pct(a.wins, a.losses))
      .slice(8),
  )
  const order = outside.sort(
    (a, b) => pct(a.wins, a.losses) - pct(b.wins, b.losses) || b.losses - a.losses || a.team.abbreviation.localeCompare(b.team.abbreviation),
  )
  const slots = order.slice(0, LOTTERY_CHANCES.length)
  const teams: LotteryTeam[] = slots.map((entry, i) => ({
    team: entry.team,
    wins: entry.wins,
    losses: entry.losses,
    chances: LOTTERY_CHANCES[i]!,
    slot: i + 1,
  }))
  // Tied records share their combinations evenly.
  for (let start = 0; start < teams.length; ) {
    let end = start + 1
    const record = pct(teams[start]!.wins, teams[start]!.losses)
    while (end < teams.length && pct(teams[end]!.wins, teams[end]!.losses) === record) end++
    if (end - start > 1) {
      const shared = teams.slice(start, end).reduce((sum, t) => sum + t.chances, 0) / (end - start)
      for (let i = start; i < end; i++) teams[i]!.chances = shared
    }
    start = end
  }
  return teams
}

/** Exact chance of each team landing each pick: result[team][pick - 1]. */
export function pickOdds(teams: LotteryTeam[]): number[][] {
  const n = teams.length
  const odds = teams.map(() => new Array<number>(n).fill(0))
  const drawn: number[] = []

  const visit = (probability: number) => {
    if (drawn.length === Math.min(DRAWN_PICKS, n)) {
      drawn.forEach((team, pick) => (odds[team]![pick]! += probability))
      let pick = drawn.length
      for (let team = 0; team < n; team++) if (!drawn.includes(team)) odds[team]![pick++]! += probability
      return
    }
    const left = teams.reduce((sum, t, i) => (drawn.includes(i) ? sum : sum + t.chances), 0)
    for (let team = 0; team < n; team++) {
      if (drawn.includes(team) || left <= 0) continue
      drawn.push(team)
      visit((probability * teams[team]!.chances) / left)
      drawn.pop()
    }
  }
  visit(1)
  return odds
}

/** One lottery night: the draft order, first pick first. */
export function drawLottery(teams: LotteryTeam[], rng: Rng): LotteryTeam[] {
  const pool = [...teams]
  const winners: LotteryTeam[] = []
  for (let pick = 0; pick < Math.min(DRAWN_PICKS, teams.length); pick++) {
    const index = weightedIndex(
      pool.map((t) => t.chances),
      rng,
    )
    winners.push(...pool.splice(index, 1))
  }
  return [...winners, ...pool]
}
