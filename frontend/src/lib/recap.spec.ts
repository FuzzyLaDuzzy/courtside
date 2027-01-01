import { describe, expect, it } from 'vitest'
import type { GameDetail, GameRating, GameRecap, GameState, GameSummary, StatLine } from '@/api/types'
import { mapGameDetail } from '@/espn/boxscore'
import { espnFixture } from '@/test/espn'
import { bestLines, biggestUpset, gameOfTheNight, lastNight, otherStats, recapGame } from './recap'

const line = (over: Partial<StatLine> = {}) =>
  ({ reb: 0, ast: 0, stl: 0, blk: 0, ...over }) as StatLine
const game = (id: string, home: number, away: number, state: GameState = 'post') =>
  ({ id, status: { state }, home: { team: { id: `${id}H` }, score: home }, away: { team: { id: `${id}A` }, score: away } }) as unknown as GameSummary
const recap = (gameId: string, over: Partial<GameRecap> = {}): GameRecap => ({ gameId, rating: null, homeChance: null, best: [], ...over })
const rated = (score: number | null) => ({ score }) as GameRating

describe('a finished game', () => {
  const detail = mapGameDetail(espnFixture('summary_final'))!

  it('keeps its best performances, best first, its rating and the chance at tip-off', () => {
    const result = recapGame(detail)
    expect(result.best.slice(0, 3).map((b) => [b.name, b.teamId, b.stats.points])).toEqual([
      ['Bam Adebayo', '14', 25],
      ['Jalen Brunson', '18', 27],
      ['Giannis Antetokounmpo', '14', 22],
    ])
    expect(result.best).toHaveLength(8)
    expect(result.homeChance).toBe(0.653)
    expect(result.rating?.label).toBe('Instant classic')
  })

  it("has no chance at tip-off when the chart starts later, or there isn't one", () => {
    const late = detail.winProbability!.points.filter((p) => p.homeScore > 0)
    expect(recapGame({ ...detail, winProbability: { pregameHome: null, points: late } }).homeChance).toBeNull()
    expect(recapGame({ ...detail, winProbability: null } as GameDetail).homeChance).toBeNull()
  })
})

describe('the night', () => {
  it('ranks the best of every game together', () => {
    const best = (id: string, score: number) => ({ id, score }) as GameRecap['best'][number]
    const games = [recap('1', { best: [best('a', 30), best('b', 10)] }), recap('2', { best: [best('c', 20)] })]
    expect(bestLines(games).map((b) => [b.id, b.gameId])).toEqual([['a', '1'], ['c', '2'], ['b', '1']])
  })

  it('has the highest rated game on top, if any is rated', () => {
    expect(gameOfTheNight([recap('1', { rating: rated(6.1) }), recap('2', { rating: rated(8.4) }), recap('3', { rating: rated(null) })])?.gameId).toBe('2')
    expect(gameOfTheNight([recap('1')])).toBeNull()
  })

  it('finds the winner nobody expected, at home or away', () => {
    const games = [game('1', 100, 90), game('2', 90, 100), game('3', 100, 90)]
    expect(biggestUpset(games, [recap('1', { homeChance: 0.42 }), recap('2', { homeChance: 0.65 }), recap('3', { homeChance: 0.9 })])).toEqual({
      gameId: '2',
      side: 'away',
      chance: expect.closeTo(0.35, 5),
    })
    expect(biggestUpset(games, [recap('1', { homeChance: 0.42 })])).toEqual({ gameId: '1', side: 'home', chance: 0.42 })
  })

  it('has no upset when every favorite won, or nobody knows who it was', () => {
    expect(biggestUpset([game('1', 100, 90)], [recap('1', { homeChance: 0.5 })])).toBeNull()
    expect(biggestUpset([game('1', 90, 100)], [recap('1')])).toBeNull()
  })
})

describe('last night', () => {
  const days = new Set(['20261230', '20261231', '20270101', '20270102'])

  it("is today's games once they are all over: the app's day ends at 6 am Eastern", () => {
    expect(lastNight('20270101', [game('1', 1, 0), game('2', 0, 0, 'postponed')], days)).toBe('20270101')
  })

  it('is the last day with games while any is still to finish', () => {
    expect(lastNight('20270101', [game('1', 1, 0), game('2', 0, 0, 'in')], days)).toBe('20261231')
    expect(lastNight('20270101', [game('1', 0, 0, 'pre')], days)).toBe('20261231')
    expect(lastNight('20261229', [], new Set(['20261223', '20261225', '20261230']))).toBe('20261225')
    expect(lastNight('20270101', [game('1', 0, 0, 'postponed')], days)).toBe('20261231')
  })

  it('is yesterday without a calendar', () => {
    expect(lastNight('20270101', [], null)).toBe('20261231')
  })
})

it('names the other stats: rebounds and assists always, steals and blocks from two', () => {
  expect(otherStats(line({ reb: 3, ast: 9, stl: 2, blk: 1 }))).toBe('3 REB · 9 AST · 2 STL')
  expect(otherStats(line({ reb: 16, ast: 0, stl: 0, blk: 4 }))).toBe('16 REB · 0 AST · 4 BLK')
})
