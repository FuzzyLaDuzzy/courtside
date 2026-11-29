import type { SeasonSimInput } from '@/api/types'
import { mulberry32, normalSource } from './random'
import { rankConference, type Standing } from './tiebreak'

/**
 * Rest-of-season Monte Carlo. Each simulated season:
 *  1. draws every team's true strength around its rating (we only estimate it),
 *  2. plays every remaining game: expected margin = strength gap + home court, plus game-to-game noise
 *     (games not on the schedule yet are played against an average team on a neutral floor),
 *  3. seeds each conference with the NBA's tiebreakers (see tiebreak.ts),
 *  4. plays the play-in (7v8, 9v10, then loser of 7v8 v winner of 9v10) and four best-of-7 rounds.
 */

export type Winner = 'home' | 'away'
/** Game id -> the side you've decided wins it. */
export type Overrides = Record<string, Winner>

export interface TeamOdds {
  id: string
  conference: string
  wins: number
  losses: number
  /** Average final record. */
  projectedWins: number
  projectedLosses: number
  /** Chance of each regular-season seed, index 0 = seed 1. */
  seeds: number[]
  top6: number
  /** Seeds 7-10. */
  playIn: number
  playoffs: number
  secondRound: number
  confFinals: number
  finals: number
  title: number
}

export interface SeasonOdds {
  sims: number
  teams: TeamOdds[]
}

export interface SeasonOptions {
  sims?: number
  seed?: number
  overrides?: Overrides
}

const SEEDS = 15

export function simulateSeason(input: SeasonSimInput, { sims = 10_000, seed = 1, overrides = {} }: SeasonOptions = {}): SeasonOdds {
  const rng = mulberry32(seed)
  const normal = normalSource(rng)
  const teams = input.teams
  const n = teams.length
  const index = new Map(teams.map((t, i) => [t.team.id, i]))
  const rating = Float64Array.from(teams, (t) => t.rating)
  const spread = Float64Array.from(teams, (t) => t.uncertainty)
  const baseWins = Int32Array.from(teams, (t) => t.wins)
  const unscheduled = Int32Array.from(teams, (t) => t.unscheduled ?? 0)
  const totalGames = Int32Array.from(teams, (t) => t.wins + t.losses + t.gamesLeft + (t.unscheduled ?? 0))
  const hca = input.homeCourt
  const sd = input.gameSd

  const games = input.remaining.filter((g) => index.has(g.home) && index.has(g.away))
  const home = Int32Array.from(games, (g) => index.get(g.home)!)
  const away = Int32Array.from(games, (g) => index.get(g.away)!)
  // 1 = home wins (decided), -1 = away wins (decided), 0 = simulate
  const forced = Int8Array.from(games, (g) => (overrides[g.id] === 'home' ? 1 : overrides[g.id] === 'away' ? -1 : 0))

  const conferences = [...new Set(teams.map((t) => t.conference))]
  const members = conferences.map((c) => teams.flatMap((t, i) => (t.conference === c ? [i] : [])))
  const divisions = [...new Set(teams.map((t) => t.division).filter((d): d is string => !!d))]
  const conferenceOf = Int8Array.from(teams, (t) => conferences.indexOf(t.conference))
  const divisionOf = Int8Array.from(teams, (t) => (t.division ? divisions.indexOf(t.division) : -1))
  // Results so far, for the tiebreakers: head-to-head wins and point differential.
  const baseHeadToHead = new Int16Array(n * n)
  input.headToHead?.forEach((row, i) => row.forEach((value, j) => (baseHeadToHead[i * n + j] = value)))
  const basePointDiff = Float64Array.from(teams, (t) => t.pointDiff ?? 0)

  const winSum = new Float64Array(n)
  const seedCount = Array.from({ length: n }, () => new Float64Array(SEEDS))
  const reached = Array.from({ length: 5 }, () => new Float64Array(n)) // playoffs, R2, conf finals, finals, title
  const strength = new Float64Array(n)
  const wins = new Int32Array(n)
  const tiebreak = new Float64Array(n)
  const headToHead = new Int16Array(n * n)
  const pointDiff = new Float64Array(n)
  const seedRank = new Int32Array(n)
  const standing: Standing = { n, wins, headToHead, conference: conferenceOf, division: divisionOf, pointDiff, coin: tiebreak }

  /** Does `a` beat `b` in one game on a's floor (or a neutral one)? */
  const beats = (a: number, b: number, edge: number) => strength[a]! - strength[b]! + edge + sd * normal() > 0
  /** Best of seven; `a` has home court (games 1, 2, 5, 7). */
  const series = (a: number, b: number) => {
    let aWins = 0
    let bWins = 0
    for (let game = 0; aWins < 4 && bWins < 4; game++) {
      const aHome = game === 0 || game === 1 || game === 4 || game === 6
      if (beats(a, b, aHome ? hca : -hca)) aWins++
      else bWins++
    }
    return aWins === 4 ? a : b
  }
  /** Home court goes to the better record; ties: the higher seed, or (in the Finals) head-to-head, then a coin flip. */
  const homeFirst = (a: number, b: number): [number, number] => {
    if (wins[a] !== wins[b]) return wins[a]! > wins[b]! ? [a, b] : [b, a]
    if (conferenceOf[a] === conferenceOf[b]) return seedRank[a]! < seedRank[b]! ? [a, b] : [b, a]
    const series = headToHead[a * n + b]! - headToHead[b * n + a]!
    if (series) return series > 0 ? [a, b] : [b, a]
    return tiebreak[a]! > tiebreak[b]! ? [a, b] : [b, a]
  }

  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < n; i++) {
      strength[i] = rating[i]! + spread[i]! * normal()
      wins[i] = baseWins[i]!
      tiebreak[i] = rng()
    }
    headToHead.set(baseHeadToHead)
    pointDiff.set(basePointDiff)
    for (let g = 0; g < games.length; g++) {
      const h = home[g]!
      const a = away[g]!
      let homeWins: boolean
      if (forced[g]) {
        homeWins = forced[g] === 1
      } else {
        const margin = strength[h]! - strength[a]! + hca + sd * normal()
        homeWins = margin > 0
        pointDiff[h]! += margin
        pointDiff[a]! -= margin
      }
      const winner = homeWins ? h : a
      wins[winner]!++
      headToHead[winner * n + (homeWins ? a : h)]!++
    }
    // Games still to be scheduled: against an average team on a neutral floor.
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < unscheduled[i]!; k++) if (strength[i]! + sd * normal() > 0) wins[i]!++
    }

    const champions: number[] = []
    for (const group of members) {
      const order = rankConference(group, standing)
      order.forEach((team, seedIndex) => {
        seedRank[team] = seedIndex
        if (seedIndex < SEEDS) seedCount[team]![seedIndex]!++
      })
      if (order.length < 10) continue // not a real league (tests)

      // Play-in: the higher seed hosts every game.
      const s7 = order[6]!
      const s8 = order[7]!
      const s9 = order[8]!
      const s10 = order[9]!
      const seventh = beats(s7, s8, hca) ? s7 : s8
      const loser78 = seventh === s7 ? s8 : s7
      const winner910 = beats(s9, s10, hca) ? s9 : s10
      const eighth = beats(loser78, winner910, hca) ? loser78 : winner910

      const seeds = [...order.slice(0, 6), seventh, eighth]
      for (const team of seeds) reached[0]![team]!++
      // 1v8, 4v5, 3v6, 2v7; winners meet in bracket order.
      let round = [
        series(seeds[0]!, seeds[7]!),
        series(seeds[3]!, seeds[4]!),
        series(seeds[2]!, seeds[5]!),
        series(seeds[1]!, seeds[6]!),
      ]
      for (const team of round) reached[1]![team]!++
      round = [series(...homeFirst(round[0]!, round[1]!)), series(...homeFirst(round[2]!, round[3]!))]
      for (const team of round) reached[2]![team]!++
      const champion = series(...homeFirst(round[0]!, round[1]!))
      reached[3]![champion]!++
      champions.push(champion)
    }
    if (champions.length === 2) reached[4]![series(...homeFirst(champions[0]!, champions[1]!))]!++
    for (let i = 0; i < n; i++) winSum[i]! += wins[i]!
  }

  return {
    sims,
    teams: teams.map((t, i) => {
      const seeds = Array.from(seedCount[i]!, (count) => count / sims)
      const share = (from: number, to: number) => seeds.slice(from, to).reduce((sum, p) => sum + p, 0)
      const projectedWins = winSum[i]! / sims
      return {
        id: t.team.id,
        conference: t.conference,
        wins: t.wins,
        losses: t.losses,
        projectedWins,
        projectedLosses: totalGames[i]! - projectedWins,
        seeds,
        top6: share(0, 6),
        playIn: share(6, 10),
        playoffs: reached[0]![i]! / sims,
        secondRound: reached[1]![i]! / sims,
        confFinals: reached[2]![i]! / sims,
        finals: reached[3]![i]! / sims,
        title: reached[4]![i]! / sims,
      }
    }),
  }
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26; error < 1e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
  const erf = 1 - poly * Math.exp(-x * x)
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
}

/** The model's chance that the home team wins one game. */
export function homeWinChance(input: SeasonSimInput, homeId: string, awayId: string): number {
  const home = input.teams.find((t) => t.team.id === homeId)
  const away = input.teams.find((t) => t.team.id === awayId)
  if (!home || !away) return 0.5
  const spread = Math.sqrt(input.gameSd ** 2 + home.uncertainty ** 2 + away.uncertainty ** 2)
  return normalCdf((home.rating - away.rating + input.homeCourt) / spread)
}
