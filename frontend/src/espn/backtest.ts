/**
 * Replay a finished season through the model, using only what was known on each day: a copy of
 * backend/app/sim/backtest.py.
 *
 * Two checks:
 * - Every game, predicted the day before it was played, scored against "the home team wins" and
 *   "the better record wins".
 * - The season-simulation inputs as they stood on a few dates (Dec 1, Jan 1, ...). The odds page's
 *   Monte Carlo runs on them and compares the odds with what actually happened.
 */
import type { Backtest, CalibrationBin, Checkpoint, GameBacktest, MonthScore, SeasonGame, SeasonOutcome, Standings, TeamRef, Upset } from '@/api/types'
import { leagueToday } from '@/lib/dates'
import { seasonLabel } from '@/lib/sim'
import { pyRound, pySum, toDatetime } from './parse'
import { bySchedule, buildSeasonInput, DEFAULT_HOME_COURT, GAME_SD, HOME_COURT_PRIOR, PRIOR_GAMES, priorsFrom, uncertainty } from './season'

/** (month, day) of each checkpoint; months before July belong to the year the season ends. */
export const CHECKPOINTS = [
  [12, 1],
  [1, 1],
  [2, 1],
  [3, 1],
] as const
export const CALIBRATION_BINS = 10 // favourites' chances from 50% to 100%, in 5-point bins
export const HOME_PRIOR_GAMES = 50 // the home-team baseline starts from a 55% home win rate
export const UPSETS = 5

// ---------------------------------------------------------------------------- erf

// FreeBSD msun's s_erf.c (the algorithm glibc's erf comes from); JavaScript has no erf.
const ERX = 8.45062911510467529297e-1
const EFX = 1.28379167095512586316e-1
const EFX8 = 1.02703333676410069053
const PP = [1.28379167095512558561e-1, -3.25042107247001499370e-1, -2.84817495755985104766e-2, -5.77027029648944159157e-3, -2.37630166566501626084e-5]
const QQ = [1, 3.97917223959155352819e-1, 6.50222499887672944485e-2, 5.08130628187576562776e-3, 1.32494738004321644526e-4, -3.96022827877536812320e-6]
const PA = [
  -2.36211856075265944077e-3, 4.14856118683748331666e-1, -3.72207876035701323847e-1, 3.18346619901161753674e-1, -1.10894694282396677476e-1,
  3.54783043256182359371e-2, -2.16637559486879084300e-3,
]
const QA = [1, 1.06420880400844228286e-1, 5.40397917702171048937e-1, 7.18286544141962662868e-2, 1.26171219808761642112e-1, 1.36370839120290507362e-2, 1.19844998467991074170e-2]
const RA = [
  -9.86494403484714822705e-3, -6.93858572707181764372e-1, -1.05586262253232909814e1, -6.23753324503260060396e1, -1.62396669462573470355e2,
  -1.84605092906711035994e2, -8.12874355063065934246e1, -9.81432934416914548592,
]
const SA = [
  1, 1.96512716674392571292e1, 1.37657754143519042600e2, 4.34565877475229228821e2, 6.45387271733267880336e2, 4.29008140027567833386e2,
  1.08635005541779435134e2, 6.57024977031928170135, -6.04244152148580987438e-2,
]
const RB = [
  -9.86494292470009928597e-3, -7.99283237680523006574e-1, -1.77579549177547519889e1, -1.60636384855821916062e2, -6.37566443368389627722e2,
  -1.02509513161107724954e3, -4.83519191608651397019e2,
]
const SB = [
  1, 3.03380607434824582924e1, 3.25792512996573918826e2, 1.53672958608443695994e3, 3.19985821950859553908e3, 2.55305040643316442583e3,
  4.74528541206955367215e2, -2.24409524465858183362e1,
]

/** c[0] + s*(c[1] + s*(c[2] + ...)), evaluated innermost first as the C source does. */
function poly(c: readonly number[], s: number): number {
  let result = c[c.length - 1]!
  for (let i = c.length - 2; i >= 0; i--) result = c[i]! + s * result
  return result
}

const words = new DataView(new ArrayBuffer(8))

export function erf(x: number): number {
  words.setFloat64(0, x)
  const hx = words.getInt32(0)
  const ix = hx & 0x7fffffff
  if (ix >= 0x7ff00000) return 1 - ((hx >>> 31) << 1) + 1 / x // erf(nan) is nan, erf(±inf) is ±1
  if (ix < 0x3feb0000) {
    // |x| < 0.84375
    if (ix < 0x3e300000) return ix < 0x00800000 ? 0.125 * (8 * x + EFX8 * x) : x + EFX * x // |x| < 2**-28
    const z = x * x
    return x + x * (poly(PP, z) / poly(QQ, z))
  }
  if (ix < 0x3ff40000) {
    // 0.84375 <= |x| < 1.25
    const s = Math.abs(x) - 1
    const ratio = poly(PA, s) / poly(QA, s)
    return hx >= 0 ? ERX + ratio : -ERX - ratio
  }
  if (ix >= 0x40180000) return hx >= 0 ? 1 - 1e-300 : 1e-300 - 1 // |x| >= 6
  const ax = Math.abs(x)
  const s = 1 / (ax * ax)
  const [R, S] = ix < 0x4006db6e ? [poly(RA, s), poly(SA, s)] : [poly(RB, s), poly(SB, s)] // |x| < 1/0.35, or above
  words.setFloat64(0, ax)
  words.setUint32(4, 0) // the low word cleared
  const z = words.getFloat64(0)
  const r = Math.exp(-z * z - 0.5625) * Math.exp((z - ax) * (z + ax) + R / S)
  return hx >= 0 ? 1 - r / ax : r / ax - 1
}

export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.sqrt(2)))
}

// ------------------------------------------------------------------------- replay

// ponytail: kept for the app's life; one season is ~1,300 dates.
const days = new Map<string, string>()

function day(game: SeasonGame): string {
  if (!game.date) return ''
  let found = days.get(game.date)
  if (found === undefined) days.set(game.date, (found = leagueToday(new Date(game.date))))
  return found
}

function final(game: SeasonGame): boolean {
  return game.state === 'post' && game.homeScore !== null && game.awayScore !== null
}

/** itertools.groupby: runs of consecutive items with the same key. */
function groupBy<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const groups: [string, T[]][] = []
  for (const item of items) {
    const k = key(item)
    const last = groups.at(-1)
    if (last && last[0] === k) last[1].push(item)
    else groups.push([k, [item]])
  }
  return groups
}

/** Simple-rating-system fit over a growing list of games, warm-started day to day. */
export class WarmRatings {
  raw: number[]
  count: number[]
  games: [number, number, number][] = [] // home, away, home margin
  homeCourt = DEFAULT_HOME_COURT

  constructor(
    readonly n: number,
    readonly priors: number[],
  ) {
    this.raw = Array<number>(n).fill(0)
    this.count = Array<number>(n).fill(0)
  }

  add(home: number, away: number, margin: number): void {
    this.games.push([home, away, margin])
    this.count[home]! += 1
    this.count[away]! += 1
  }

  refit(iterations: number): void {
    if (!this.games.length) return
    const { count, n } = this
    let rating = this.raw
    for (let it = 0; it < iterations; it++) {
      const residual = pySum(this.games.map(([h, a, m]) => m - (rating[h]! - rating[a]!)))
      const hca = (residual + DEFAULT_HOME_COURT * HOME_COURT_PRIOR) / (this.games.length + HOME_COURT_PRIOR)
      const totals = Array<number>(n).fill(0)
      for (const [h, a, m] of this.games) {
        const adjusted = m - hca
        totals[h]! += adjusted + rating[a]!
        totals[a]! += -adjusted + rating[h]!
      }
      const updated = totals.map((total, i) => (count[i] ? total / count[i]! : 0))
      const rated = updated.filter((_, i) => count[i])
      const center = pySum(rated) / rated.length
      rating = updated.map((value, i) => (count[i] ? value - center : 0))
      this.homeCourt = hca
    }
    this.raw = rating
  }

  rating(i: number): number {
    const c = this.count[i]!
    return (this.raw[i]! * c + this.priors[i]! * PRIOR_GAMES) / (c + PRIOR_GAMES)
  }

  homeChance(home: number, away: number): number {
    const uh = uncertainty(this.count[home]!)
    const ua = uncertainty(this.count[away]!)
    const spread = Math.sqrt(GAME_SD * GAME_SD + uh * uh + ua * ua)
    return normalCdf((this.rating(home) - this.rating(away) + this.homeCourt) / spread)
  }
}

interface Row {
  game: SeasonGame
  day: string
  p: number
  homeWon: boolean
  homeRule: number
  recordRight: boolean
}

const favouriteRight = (p: number, homeWon: boolean) => p >= 0.5 === homeWon
const chanceOf = (p: number) => Math.max(p, 1 - p)
const squared = (x: number) => x * x
const count = (values: boolean[]) => values.filter(Boolean).length

export function scoreGames(games: SeasonGame[], teamIds: string[], priors: Map<string, number>, refs: Map<string, TeamRef>): GameBacktest {
  const index = new Map(teamIds.map((t, i) => [t, i]))
  const played = games.filter((g) => final(g) && index.has(g.home) && index.has(g.away)).sort(bySchedule)
  const model = new WarmRatings(teamIds.length, teamIds.map((t) => priors.get(t) ?? 0))
  const recordW = Array<number>(teamIds.length).fill(0)
  const recordL = Array<number>(teamIds.length).fill(0)
  const pct = (t: number) => (recordW[t]! + recordL[t]! ? recordW[t]! / (recordW[t]! + recordL[t]!) : 0.5)
  let homeWins = 0

  const rows: Row[] = []
  let first = true
  for (const [today, dayGames] of groupBy(played, day)) {
    model.refit(first ? 100 : 12)
    first = false
    const homeRule = (homeWins + 0.55 * HOME_PRIOR_GAMES) / (model.games.length + HOME_PRIOR_GAMES)
    for (const g of dayGames) {
      const [h, a] = [index.get(g.home)!, index.get(g.away)!]
      const homeWon = g.homeScore! > g.awayScore!
      const recordPickHome = pct(h) >= pct(a)
      rows.push({ game: g, day: today, p: model.homeChance(h, a), homeWon, homeRule, recordRight: recordPickHome === homeWon })
    }
    for (const g of dayGames) {
      const [h, a] = [index.get(g.home)!, index.get(g.away)!]
      model.add(h, a, g.homeScore! - g.awayScore!)
      const [winner, loser] = g.homeScore! > g.awayScore! ? [h, a] : [a, h]
      recordW[winner]! += 1
      recordL[loser]! += 1
      if (g.homeScore! > g.awayScore!) homeWins += 1
    }
  }

  const n = rows.length
  if (!n) return { games: 0, accuracy: 0, brier: 0, logLoss: 0, homeAccuracy: 0, homeBrier: 0, recordAccuracy: 0, calibration: [], byMonth: [], upsets: [] }

  const y = (r: Row) => (r.homeWon ? 1 : 0)
  const brier = pySum(rows.map((r) => squared(r.p - y(r)))) / n
  const logLoss = -pySum(rows.map((r) => Math.log(Math.max(1e-12, r.homeWon ? r.p : 1 - r.p)))) / n
  const accuracy = count(rows.map((r) => favouriteRight(r.p, r.homeWon))) / n

  const bins: [number, boolean][][] = Array.from({ length: CALIBRATION_BINS }, () => [])
  for (const r of rows) {
    const chance = chanceOf(r.p)
    bins[Math.min(CALIBRATION_BINS - 1, Math.trunc(((chance - 0.5) / 0.5) * CALIBRATION_BINS))]!.push([chance, favouriteRight(r.p, r.homeWon)])
  }
  const calibration: CalibrationBin[] = bins.flatMap((b, i) =>
    b.length
      ? [
          {
            low: pyRound(0.5 + (i * 0.5) / CALIBRATION_BINS, 3),
            high: pyRound(0.5 + ((i + 1) * 0.5) / CALIBRATION_BINS, 3),
            predicted: pySum(b.map(([c]) => c)) / b.length,
            actual: count(b.map(([, right]) => right)) / b.length,
            games: b.length,
          },
        ]
      : [],
  )

  const byMonth: MonthScore[] = groupBy(rows, (r) => `${r.day.slice(0, 4)}-${r.day.slice(4, 6)}`).map(([month, items]) => ({
    month,
    games: items.length,
    accuracy: count(items.map((r) => favouriteRight(r.p, r.homeWon))) / items.length,
    brier: pySum(items.map((r) => squared(r.p - y(r)))) / items.length,
  }))

  const wrong = rows.filter((r) => !favouriteRight(r.p, r.homeWon)).sort((a, b) => chanceOf(b.p) - chanceOf(a.p))
  const upsets: Upset[] = []
  for (const { game: g, p } of wrong.slice(0, UPSETS)) {
    const homeFav = p >= 0.5
    const [fav, dog] = homeFav ? [g.home, g.away] : [g.away, g.home]
    const [favScore, dogScore] = homeFav ? [g.homeScore, g.awayScore] : [g.awayScore, g.homeScore]
    const favorite = refs.get(fav)
    const underdog = refs.get(dog)
    if (favorite && underdog) {
      upsets.push({ gameId: g.id, date: g.date, favorite, underdog, chance: chanceOf(p), favoriteScore: favScore || 0, underdogScore: dogScore || 0 })
    }
  }

  return {
    games: n,
    accuracy,
    brier,
    logLoss,
    homeAccuracy: count(rows.map((r) => r.homeWon)) / n,
    homeBrier: pySum(rows.map((r) => squared(r.homeRule - y(r)))) / n,
    recordAccuracy: count(rows.map((r) => r.recordRight)) / n,
    calibration,
    byMonth,
    upsets,
  }
}

export function outcome(regular: SeasonGame[], postseason: SeasonGame[]): SeasonOutcome {
  const wins: Record<string, number> = {}
  const losses: Record<string, number> = {}
  for (const g of regular) {
    if (!final(g)) continue
    const [winner, loser] = g.homeScore! > g.awayScore! ? [g.home, g.away] : [g.away, g.home]
    wins[winner] = (wins[winner] ?? 0) + 1
    losses[loser] = (losses[loser] ?? 0) + 1
  }
  const playoffWins = new Map<string, number>()
  const teams = new Set<string>()
  for (const g of postseason) {
    teams.add(g.home).add(g.away)
    if (final(g)) {
      const winner = g.homeScore! > g.awayScore! ? g.home : g.away
      playoffWins.set(winner, (playoffWins.get(winner) ?? 0) + 1)
    }
  }
  // 16 wins takes the title; a Finals team has won at least 12, a conference finalist at most 11.
  const champion = [...playoffWins].find(([, w]) => w >= 16)?.[0] ?? null
  const finalists = [...playoffWins]
    .filter(([, w]) => w >= 12)
    .map(([t]) => t)
    .sort()
  return { wins, losses, playoffs: [...teams].sort(), finalists, champion }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (value: number) => String(value).padStart(2, '0')

/** [YYYYMMDD, label] for each checkpoint of the season that ends in `season`. */
export function checkpointDates(season: number): [string, string][] {
  return CHECKPOINTS.map(([month, d]) => [`${month < 7 ? season : season - 1}${pad(month)}${pad(d)}`, `${MONTHS[month - 1]} ${d}`])
}

export function buildBacktest(
  season: number,
  regular: SeasonGame[],
  postseason: SeasonGame[],
  standings: Standings,
  lastSeason: Map<string, number>,
  divisions: Map<string, string>,
  now: Date,
): Backtest {
  const refs = new Map(standings.conferences.flatMap((c) => c.entries.map((e) => [e.team.id, e.team] as const)))
  const teamIds = [...refs.keys()].sort()
  const games = scoreGames(regular, teamIds, priorsFrom(lastSeason), refs)

  const checkpoints: Checkpoint[] = checkpointDates(season).map(([on, label]) => {
    const asOf = regular.map((g) => (final(g) && day(g) < on ? g : { ...g, state: 'pre' as const, homeScore: null, awayScore: null }))
    const moment = new Date(Date.UTC(Number(on.slice(0, 4)), Number(on.slice(4, 6)) - 1, Number(on.slice(6)), 12))
    return {
      date: `${on.slice(0, 4)}-${on.slice(4, 6)}-${on.slice(6)}`,
      label,
      input: buildSeasonInput(standings, asOf, moment, lastSeason, divisions),
    }
  })
  return {
    season: seasonLabel(season),
    generated: toDatetime(now.toISOString())!,
    games,
    checkpoints,
    outcome: outcome(regular, postseason),
  }
}
