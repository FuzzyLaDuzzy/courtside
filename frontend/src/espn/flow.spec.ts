// The cases of backend/tests/test_flow.py that need no whole game (boxscore.spec.ts has the rest;
// the day's ratings stay on the server).
import { describe, expect, it } from 'vitest'
import type { GameState, GameSummary, GameTeam } from '@/api/types'
import { espnFixture } from '@/test/espn'
import { type Basket, currentRun, findRuns, leadChanges, rateGame, scoringPlays } from './flow'

const TEAMS = { home: '18', away: '14' }

/** Baskets in order, `every` seconds apart, keeping the running score. */
function baskets(scores: [Basket['side'], number][], every = 20): Basket[] {
  let home = 0
  let away = 0
  return scores.map(([side, points], i) => {
    home += side === 'home' ? points : 0
    away += side === 'away' ? points : 0
    return { side, points, elapsed: i * every, period: 1, clock: '', home, away }
  })
}

function game(state: GameState, home: number, away: number, { period = 4, clock = null as string | null, quarters = 4 } = {}): GameSummary {
  const side = (id: string, homeAway: 'home' | 'away', score: number): GameTeam => ({
    team: { id, abbreviation: id, name: id, displayName: id, location: null, color: null, altColor: null, logo: null, logoDark: null },
    homeAway,
    score,
    winner: null,
    record: null,
    linescores: Array<number>(quarters).fill(0),
    leader: null,
  })
  return {
    id: '1',
    date: null,
    status: { state, phase: null, period, clock, detail: null, completed: false },
    home: side('18', 'home', home),
    away: side('14', 'away', away),
    venue: null,
    broadcast: null,
    note: null,
  }
}

const repeat = <T>(item: T, times: number): T[] => Array<T>(times).fill(item)

describe('scoring plays', () => {
  it('follow the score to the final', () => {
    const found = scoringPlays(espnFixture('summary_final'))
    expect([found.at(-1)!.home, found.at(-1)!.away]).toEqual([105, 108]) // MIA 108 @ NY 105
    expect(found.filter((b) => b.side === 'away').reduce((sum, b) => sum + b.points, 0)).toBe(108)
    expect(found.every((b, i) => i === 0 || found[i - 1]!.elapsed <= b.elapsed)).toBe(true)
  })

  it('round a half second of game time to even, as Python does', () => {
    const play = (clock: string, homeScore: number) => ({ homeScore, awayScore: 0, period: { number: 1 }, clock: { displayValue: clock } })
    // 720 - 45.5 = 674.5 and 720 - 44.5 = 675.5
    expect(scoringPlays({ plays: [play('45.5', 2), play('44.5', 4)] }).map((b) => b.elapsed)).toEqual([674, 676])
  })
})

describe('runs', () => {
  it('are big unanswered stretches', () => {
    // 2 + 3 + 2 + 3 = 10 unanswered points for home, then the away team answers.
    const found = findRuns(baskets([['away', 2], ['home', 2], ['home', 3], ['home', 2], ['home', 3], ['away', 2]]), TEAMS)
    expect(found).toHaveLength(1)
    const run = found[0]!
    expect([run.teamId, run.points, run.allowed]).toEqual(['18', 10, 0])
    expect([run.awayBefore, run.homeBefore, run.homeAfter]).toEqual([2, 0, 10])
  })

  it('can allow a basket but not too many', () => {
    const twelveTwo = baskets([['home', 3], ['home', 2], ['away', 2], ['home', 3], ['home', 2], ['home', 2]])
    expect(findRuns(twelveTwo, TEAMS).map((r) => [r.points, r.allowed])).toEqual([[12, 2]])
    const traded = baskets([['home', 3], ['away', 2], ['home', 3], ['away', 2], ['home', 3], ['away', 2], ['home', 2]])
    expect(findRuns(traded, TEAMS)).toEqual([]) // 11-6 is trading baskets, not a run
  })

  it("don't overlap and stay short", () => {
    const found = findRuns(baskets([...repeat<[Basket['side'], number]>(['home', 2], 5), ...repeat<[Basket['side'], number]>(['away', 3], 4), ...repeat<[Basket['side'], number]>(['home', 2], 4)]), TEAMS)
    expect(found.map((r) => [r.teamId, r.points])).toEqual([['18', 10], ['14', 12], ['18', 8]])
    const slow = baskets(repeat<[Basket['side'], number]>(['home', 2], 5), 150) // 10 points over 10 minutes
    expect(findRuns(slow, TEAMS)).toEqual([])
  })

  it('can still be going in a live game', () => {
    const going = currentRun(baskets([['away', 3], ['home', 2], ['home', 3], ['home', 2], ['home', 2]]), TEAMS)
    expect(going?.ongoing).toBe(true)
    expect([going!.points, going!.allowed]).toEqual([9, 0])
    expect(currentRun(baskets([['home', 2], ['home', 3], ['home', 2], ['away', 3]]), TEAMS)).toBeNull()
  })
})

it('counts lead changes', () => {
  expect(leadChanges(baskets([['home', 2], ['away', 3], ['home', 2], ['home', 2]]))).toBe(2)
})

describe('rating', () => {
  const plays = Array.from({ length: 40 }, (_, i) => ({ id: String(i), period: { number: 1 + Math.floor(i / 10) } }))
  const chances = (values: number[]) => ({
    plays,
    winprobability: values.map((c, i) => ({ playId: String(i), homeWinPercentage: c })),
  })

  it('calls a flat game a blowout, and counts comebacks', () => {
    const blowout = rateGame(chances(repeat(0.95, 40)), game('post', 120, 95), [])
    expect(blowout!.score).toBeLessThan(1)
    expect(blowout!.label).toBe('Blowout')

    // The home team was down to 5% in the 4th quarter and won in overtime.
    const swing = chances([...repeat(0.5, 20), ...repeat(0.05, 10), ...repeat(0.9, 10)])
    const comeback = rateGame(swing, game('post', 112, 110, { period: 5, quarters: 5 }), [])
    expect(comeback!.tags.slice(0, 2)).toEqual(['Overtime', 'Comeback'])
    expect(comeback!.winnerLowest).toBe(0.05)
    expect(comeback!.score).toBeGreaterThan(blowout!.score!)
  })

  it('says close late for a live game, with no score yet', () => {
    const close = rateGame({}, game('in', 101, 99, { period: 4, clock: '3:10' }), [])
    expect(close!.closeLate).toBe(true)
    expect(close!.score).toBeNull()
    expect(close!.final).toBe(false)
    const early = rateGame({}, game('in', 30, 28, { period: 1, clock: '2:00' }), [])
    expect(early!.closeLate).toBe(false)
    expect(rateGame({}, game('pre', 0, 0, { period: 0 }), [])).toBeNull()
  })
})
