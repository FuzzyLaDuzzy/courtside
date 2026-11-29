import type { Matchup, MatchupTeam, SimPlayer, TeamRates, TeamRef } from '@/api/types'
import { mulberry32, type Rng, weightedIndex } from './random'

/**
 * Possession-by-possession game simulation from season stats.
 *
 * Every rate (turnovers, free-throw trips, three-point share, shooting, offensive rebounds)
 * starts from the offense's season number and is adjusted for what the defense allows,
 * relative to the league ("log5"): a 40% shooting offense against a defense that allows 2
 * points below average gets a little less. Home court nudges shooting by about the league's
 * home edge. Shots, rebounds, assists, steals and blocks go to players in proportion to their
 * own season numbers, and each player shoots his own (regressed) percentages.
 */

export type Side = 'home' | 'away'

export interface BoxLine {
  id: string
  name: string
  shortName: string
  position: string | null
  headshot: string | null
  min: number
  pts: number
  fgm: number
  fga: number
  tpm: number
  tpa: number
  ftm: number
  fta: number
  reb: number
  ast: number
  stl: number
  blk: number
  tov: number
}

export interface PlayEvent {
  /** Seconds of game time played. */
  elapsed: number
  period: number
  /** Time left in the period, e.g. "7:42". */
  clock: string
  side: Side
  text: string
  points: number
  homeScore: number
  awayScore: number
}

export interface GameResult {
  home: number
  away: number
  periods: number
  possessions: { home: number; away: number }
  quarters: { home: number[]; away: number[] }
  box: { home: BoxLine[]; away: BoxLine[] }
  /** Only when logging: every play, and the margin (home minus away) after each score. */
  plays: PlayEvent[]
  flow: [elapsed: number, margin: number][]
}

interface Unit {
  side: Side
  team: TeamRef
  players: SimPlayer[]
  /** Per possession, against this opponent. */
  turnover: number
  trip: number
  threeShare: number
  offRebound: number
  assisted: number
  /** When defending: steals per opponent turnover, blocks per opponent miss. */
  stealShare: number
  blockShare: number
  /** Player weights and percentages (same order as `players`). */
  w3: Float64Array
  w2: Float64Array
  wFt: Float64Array
  wReb: Float64Array
  wAst: Float64Array
  wStl: Float64Array
  wBlk: Float64Array
  wTov: Float64Array
  p3: Float64Array
  p2: Float64Array
  pFt: Float64Array
  minutes: Float64Array
}

export interface PreparedGame {
  home: Unit
  away: Unit
  /** Average seconds per possession. */
  possessionSeconds: number
}

const REGULATION = 4
const QUARTER = 720
const OVERTIME = 300
// Regression toward the team's percentage: a player's first N attempts count for less.
const PRIOR_3 = 40
const PRIOR_2 = 60
const PRIOR_FT = 25

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const ratio = (a: number, b: number) => (b > 0 ? a / b : 0)
const possessions = (r: TeamRates) => r.fga - r.oreb + r.tov + 0.44 * r.fta
/** Offense rate x defense rate / league rate, kept to a sane probability. */
const blend = (offense: number, defense: number, league: number) =>
  clamp(league > 0 && defense > 0 ? (offense * defense) / league : offense, 0.001, 0.95)
const twoPct = (r: TeamRates) => ratio(r.fgm - r.tpm, r.fga - r.tpa)
const orebPct = (r: TeamRates, against: TeamRates) => ratio(r.oreb, r.oreb + against.dreb)

/** Stand-in when a team has no player stats: the team as one "player". */
function teamAsPlayer(side: MatchupTeam): SimPlayer {
  const o = side.offense
  return {
    id: `team-${side.team.id}`,
    name: side.team.displayName,
    shortName: side.team.abbreviation,
    position: null,
    headshot: null,
    games: o.games,
    minutes: 240,
    points: o.points,
    fgm: o.fgm,
    fga: o.fga,
    tpm: o.tpm,
    tpa: o.tpa,
    ftm: o.ftm,
    fta: o.fta,
    reb: o.oreb + o.dreb,
    ast: o.ast,
    stl: o.stl,
    blk: o.blk,
    tov: o.tov,
    injury: null,
  }
}

function unit(side: Side, own: MatchupTeam, opponent: MatchupTeam, league: TeamRates, edge: number, includeInjured: boolean): Unit {
  const O = own.offense
  const vsOpp = opponent.defense // what opponents of the defense average
  const available = own.players.filter((p) => includeInjured || p.injury?.toLowerCase() !== 'out')
  const players = available.length ? available : [teamAsPlayer(own)]

  const make3 = blend(ratio(O.tpm, O.tpa), ratio(vsOpp.tpm, vsOpp.tpa), ratio(league.tpm, league.tpa)) * edge
  const make2 = blend(twoPct(O), twoPct(vsOpp), twoPct(league)) * edge
  const team3 = ratio(O.tpm, O.tpa) || make3
  const team2 = twoPct(O) || make2
  const teamFt = ratio(O.ftm, O.fta) || 0.78
  const total = (p: SimPlayer, perGame: number) => perGame * Math.max(p.games, 1)

  return {
    side,
    team: own.team,
    players,
    turnover: blend(ratio(O.tov, possessions(O)), ratio(vsOpp.tov, possessions(vsOpp)), ratio(league.tov, possessions(league))),
    trip: blend(ratio(0.5 * O.fta, possessions(O)), ratio(0.5 * vsOpp.fta, possessions(vsOpp)), ratio(0.5 * league.fta, possessions(league))),
    threeShare: blend(ratio(O.tpa, O.fga), ratio(vsOpp.tpa, vsOpp.fga), ratio(league.tpa, league.fga)),
    offRebound: blend(orebPct(O, own.defense), orebPct(vsOpp, opponent.offense), orebPct(league, league)),
    assisted: clamp(ratio(O.ast, O.fgm), 0, 0.95),
    stealShare: clamp(ratio(O.stl, own.defense.tov), 0, 0.9),
    blockShare: clamp(ratio(O.blk, own.defense.fga - own.defense.fgm), 0, 0.5),
    w3: Float64Array.from(players, (p) => p.tpa),
    w2: Float64Array.from(players, (p) => Math.max(0, p.fga - p.tpa)),
    wFt: Float64Array.from(players, (p) => p.fta),
    wReb: Float64Array.from(players, (p) => p.reb),
    wAst: Float64Array.from(players, (p) => p.ast),
    wStl: Float64Array.from(players, (p) => p.stl),
    wBlk: Float64Array.from(players, (p) => p.blk),
    wTov: Float64Array.from(players, (p) => p.tov),
    p3: Float64Array.from(players, (p) =>
      clamp(((total(p, p.tpm) + PRIOR_3 * team3) / (total(p, p.tpa) + PRIOR_3)) * (make3 / team3), 0.05, 0.75),
    ),
    p2: Float64Array.from(players, (p) =>
      clamp(
        ((total(p, p.fgm - p.tpm) + PRIOR_2 * team2) / (total(p, p.fga - p.tpa) + PRIOR_2)) * (make2 / team2),
        0.1,
        0.85,
      ),
    ),
    pFt: Float64Array.from(players, (p) => clamp((total(p, p.ftm) + PRIOR_FT * teamFt) / (total(p, p.fta) + PRIOR_FT), 0.3, 0.98)),
    minutes: Float64Array.from(players, (p) => p.minutes),
  }
}

export function prepareGame(matchup: Matchup, { includeInjured = false } = {}): PreparedGame {
  // Home court: about half the league's home edge (in points) on each side's shooting.
  const edge = matchup.homeCourt / 2 / Math.max(matchup.league.points, 1)
  const pace = (team: MatchupTeam) => (possessions(team.offense) + possessions(team.defense)) / 2
  const gamePace = (pace(matchup.home) * pace(matchup.away)) / Math.max(possessions(matchup.league), 1)
  return {
    home: unit('home', matchup.home, matchup.away, matchup.league, 1 + edge, includeInjured),
    away: unit('away', matchup.away, matchup.home, matchup.league, 1 - edge, includeInjured),
    // Two possessions per "pace" unit share the 48 minutes; offensive rebounds add a little time.
    possessionSeconds: (QUARTER * REGULATION) / (2 * clamp(gamePace, 80, 120)) / 1.05,
  }
}

// ------------------------------------------------------------------ playing

const THREES = ['3-pointer', 'step-back 3', 'corner 3', 'pull-up 3', 'catch-and-shoot 3']
const TWOS = ['layup', 'jumper', 'dunk', 'floater', 'hook shot', 'driving layup', 'mid-range jumper']
const TURNOVERS = ['bad pass', 'traveling', 'offensive foul', 'lost ball', 'shot-clock violation']
const ORDINAL = ['1st', '2nd', '3rd', '4th']

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function emptyLine(p: SimPlayer): BoxLine {
  return {
    id: p.id,
    name: p.name,
    shortName: p.shortName,
    position: p.position,
    headshot: p.headshot,
    min: 0,
    pts: 0,
    fgm: 0,
    fga: 0,
    tpm: 0,
    tpa: 0,
    ftm: 0,
    fta: 0,
    reb: 0,
    ast: 0,
    stl: 0,
    blk: 0,
    tov: 0,
  }
}

const pick = <T>(items: readonly T[], rng: Rng) => items[Math.floor(rng() * items.length)]!

/** Weighted pick, never `exclude` (unless he's the only option). */
function pickOther(weights: Float64Array, exclude: number, rng: Rng): number {
  let total = 0
  for (let i = 0; i < weights.length; i++) if (i !== exclude) total += weights[i]!
  if (total <= 0) return exclude
  let target = rng() * total
  for (let i = 0; i < weights.length; i++) {
    if (i === exclude) continue
    target -= weights[i]!
    if (target < 0) return i
  }
  return exclude === 0 ? weights.length - 1 : 0
}

export function playGame(game: PreparedGame, rng: Rng, { log = false } = {}): GameResult {
  const units = { home: game.home, away: game.away }
  const box = {
    home: game.home.players.map(emptyLine),
    away: game.away.players.map(emptyLine),
  }
  const score = { home: 0, away: 0 }
  const possessionCount = { home: 0, away: 0 }
  const quarters = { home: [] as number[], away: [] as number[] }
  const plays: PlayEvent[] = []
  const flow: [number, number][] = [[0, 0]]

  let period = 1
  let left = QUARTER
  let elapsed = 0
  const tipWinner: Side = rng() < 0.5 ? 'home' : 'away'
  const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')
  let offense: Side = tipWinner

  const record = (side: Side, text: string, points = 0) => {
    if (!log) return
    plays.push({ elapsed, period, clock: formatClock(left), side, text, points, homeScore: score.home, awayScore: score.away })
    if (points) flow.push([elapsed, score.home - score.away])
  }
  const spend = (seconds: number) => {
    const used = Math.min(seconds, left)
    left -= used
    elapsed += used
  }
  const addPoints = (side: Side, points: number) => {
    score[side] += points
    const q = quarters[side]
    q[period - 1] = (q[period - 1] ?? 0) + points
  }

  const possession = (side: Side) => {
    const o = units[side]
    const d = units[other(side)]
    const ob = box[side]
    const db = box[other(side)]
    const base = game.possessionSeconds
    possessionCount[side]++
    spend(base * (0.45 + rng() * 1.1))

    const roll = rng()
    if (roll < o.turnover) {
      const loser = weightedIndex(o.wTov, rng)
      ob[loser]!.tov++
      if (rng() < d.stealShare) {
        const thief = weightedIndex(d.wStl, rng)
        db[thief]!.stl++
        record(side, `${db[thief]!.shortName} steals it from ${ob[loser]!.shortName}`)
      } else {
        record(side, `${ob[loser]!.shortName} turnover (${pick(TURNOVERS, rng)})`)
      }
      return
    }
    if (roll < o.turnover + o.trip) {
      const shooter = weightedIndex(o.wFt, rng)
      let made = 0
      for (let shot = 0; shot < 2; shot++) if (rng() < o.pFt[shooter]!) made++
      const line = ob[shooter]!
      line.fta += 2
      line.ftm += made
      line.pts += made
      addPoints(side, made)
      const shots = made === 2 ? 'makes both free throws' : made === 1 ? 'makes 1 of 2 free throws' : 'misses both free throws'
      record(side, `${line.shortName} ${shots}`, made)
      return
    }

    // A shot, and maybe more after an offensive rebound.
    for (let attempt = 0; attempt < 6; attempt++) {
      const three = rng() < o.threeShare
      const shooter = weightedIndex(three ? o.w3 : o.w2, rng)
      const line = ob[shooter]!
      const describe = attempt > 0 && !three && rng() < 0.4 ? 'putback' : pick(three ? THREES : TWOS, rng)
      line.fga++
      if (three) line.tpa++
      if (rng() < (three ? o.p3 : o.p2)[shooter]!) {
        const points = three ? 3 : 2
        line.fgm++
        if (three) line.tpm++
        line.pts += points
        addPoints(side, points)
        let text = `${line.shortName} makes a ${describe}`
        if (rng() < o.assisted) {
          const helper = pickOther(o.wAst, shooter, rng)
          if (helper !== shooter) {
            ob[helper]!.ast++
            text += ` (${ob[helper]!.shortName} assists)`
          }
        }
        record(side, text, points)
        return
      }
      let text = `${line.shortName} misses a ${describe}`
      if (rng() < d.blockShare) {
        const blocker = weightedIndex(d.wBlk, rng)
        db[blocker]!.blk++
        text += `, blocked by ${db[blocker]!.shortName}`
      }
      if (rng() < o.offRebound && left > 1) {
        const rebounder = weightedIndex(o.wReb, rng)
        ob[rebounder]!.reb++
        record(side, `${text}; ${ob[rebounder]!.shortName} grabs the offensive rebound`)
        spend(base * (0.15 + rng() * 0.3))
        continue
      }
      db[weightedIndex(d.wReb, rng)]!.reb++
      record(side, text)
      return
    }
  }

  for (;;) {
    while (left > 0) {
      possession(offense)
      offense = other(offense)
    }
    const name = period <= REGULATION ? `the ${ORDINAL[period - 1]} quarter` : 'overtime'
    for (const side of ['home', 'away'] as const) quarters[side][period - 1] ??= 0
    record(offense, `End of ${name}`)
    if (period >= REGULATION && score.home !== score.away) break
    period++
    left = period <= REGULATION ? QUARTER : OVERTIME
    // Opening-tip loser starts the 2nd and 3rd quarters; the winner starts the 4th; overtimes tip again.
    offense = period === 2 || period === 3 ? other(tipWinner) : period === 4 ? tipWinner : rng() < 0.5 ? 'home' : 'away'
  }

  // Minutes: season shares of the 240 (plus 25 per overtime) available.
  const gameMinutes = 5 * (REGULATION * 12 + Math.max(0, period - REGULATION) * 5)
  for (const side of ['home', 'away'] as const) {
    const minutes = units[side].minutes
    const sum = minutes.reduce((a, b) => a + b, 0)
    box[side].forEach((line, i) => (line.min = sum > 0 ? Math.round((minutes[i]! / sum) * gameMinutes) : 0))
  }

  return { home: score.home, away: score.away, periods: period, possessions: possessionCount, quarters, box, plays, flow }
}

// ------------------------------------------------------------- many games

export interface PlayerAverage {
  id: string
  shortName: string
  pts: number
  reb: number
  ast: number
}

export interface SeriesSummary {
  games: number
  homeWins: number
  overtimes: number
  avgHome: number
  avgAway: number
  /** Home minus away, one entry per game. */
  margins: number[]
  leaders: { home: PlayerAverage[]; away: PlayerAverage[] }
}

export function simulateMany(game: PreparedGame, games: number, seed: number): SeriesSummary {
  const rng = mulberry32(seed)
  const margins: number[] = []
  let homeWins = 0
  let overtimes = 0
  let homePoints = 0
  let awayPoints = 0
  const totals = {
    home: game.home.players.map((p) => ({ id: p.id, shortName: p.shortName, pts: 0, reb: 0, ast: 0 })),
    away: game.away.players.map((p) => ({ id: p.id, shortName: p.shortName, pts: 0, reb: 0, ast: 0 })),
  }
  for (let i = 0; i < games; i++) {
    const result = playGame(game, rng)
    if (result.home > result.away) homeWins++
    if (result.periods > REGULATION) overtimes++
    homePoints += result.home
    awayPoints += result.away
    margins.push(result.home - result.away)
    for (const side of ['home', 'away'] as const) {
      result.box[side].forEach((line, j) => {
        const total = totals[side][j]!
        total.pts += line.pts
        total.reb += line.reb
        total.ast += line.ast
      })
    }
  }
  const average = (list: PlayerAverage[]) =>
    list
      .map((p) => ({ ...p, pts: p.pts / games, reb: p.reb / games, ast: p.ast / games }))
      .sort((a, b) => b.pts - a.pts)
  return {
    games,
    homeWins,
    overtimes,
    avgHome: homePoints / games,
    avgAway: awayPoints / games,
    margins,
    leaders: { home: average(totals.home), away: average(totals.away) },
  }
}
