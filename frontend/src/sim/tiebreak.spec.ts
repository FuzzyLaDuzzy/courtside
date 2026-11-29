import { describe, expect, it } from 'vitest'
import { rankConference, type Standing } from './tiebreak'

/** Six teams in one conference: 0-2 in division 0, 3-5 in division 1. */
function standing(wins: number[], beats: [winner: number, loser: number, times?: number][] = [], coin?: number[]): Standing {
  const n = wins.length
  const headToHead = new Array<number>(n * n).fill(0)
  for (const [winner, loser, times = 1] of beats) headToHead[winner * n + loser]! += times
  return {
    n,
    wins,
    headToHead,
    conference: wins.map(() => 0),
    division: wins.map((_, t) => (t < 3 ? 0 : 1)),
    pointDiff: wins.map(() => 0),
    coin: coin ?? wins.map((_, t) => t / 10), // by default, higher index wins the coin flip
  }
}
const all = [0, 1, 2, 3, 4, 5]

describe('NBA tiebreakers', () => {
  it('orders by record first', () => {
    expect(rankConference(all, standing([50, 40, 30, 45, 35, 25]))).toEqual([0, 3, 1, 4, 2, 5])
  })

  it('two teams: head-to-head beats everything else', () => {
    // Teams 1 and 4 tied at 40; 1 won the season series 2-1 (the coin would favour 4).
    const st = standing([50, 40, 30, 45, 40, 25], [[1, 4, 2], [4, 1, 1]])
    expect(rankConference(all, st).slice(2, 4)).toEqual([1, 4])
  })

  it('two teams: a division leader wins a split series', () => {
    // 2 leads division 0 only if 0 and 1 are worse: make 2 the division-0 leader at 40, tied with 4 (not a leader).
    const st = standing([30, 20, 40, 45, 40, 25], [[2, 4], [4, 2]])
    const ranked = rankConference(all, st)
    expect(ranked.indexOf(2)).toBeLessThan(ranked.indexOf(4))
  })

  it('two teams in one division: division record, then conference record', () => {
    // 0 and 1 tied at 40, split 1-1; 0 went 3-1 against the division, 1 went 2-2.
    const st = standing(
      [40, 40, 30, 50, 20, 25],
      [
        [0, 1], [1, 0],
        [0, 2, 2],
        [1, 2], [2, 1],
        [2, 0],
      ],
    )
    const ranked = rankConference(all, st)
    expect(ranked.indexOf(0)).toBeLessThan(ranked.indexOf(1))
  })

  it('three teams: division leaders first', () => {
    // 1, 3 and 4 tied at 40; 3 and 4 share the lead of division 1, so both go ahead of 1
    // even though 1 beat each of them three times.
    const st = standing([50, 40, 30, 40, 40, 25], [[1, 3, 3], [1, 4, 3]])
    const [first, second, third] = rankConference(all, st).slice(1, 4)
    expect(new Set([first, second])).toEqual(new Set([3, 4]))
    expect(third).toBe(1)
  })

  it('three teams: record among the tied teams, then the last two start over', () => {
    // 1, 2 and 4 tied at 40 and none leads a division. Among them 2 went 2-0, 1 and 4 went 1-2.
    // 1 and 4 then start over: split head-to-head, different divisions, so conference record
    // decides (1 also beat 5), even though the coin flip would favour 4.
    const st = standing(
      [50, 40, 40, 45, 40, 25],
      [
        [2, 1], [2, 4],
        [1, 4], [4, 1],
        [1, 5],
      ],
    )
    expect(rankConference(all, st).slice(1, 5)).toEqual([3, 2, 1, 4])
  })

  it('falls back to point differential, then a coin flip', () => {
    const tied = standing([40, 10, 10, 40, 10, 10])
    tied.division = [-1, -1, -1, -1, -1, -1] // no division data: those steps are skipped
    tied.pointDiff = [5, 0, 0, 90, 0, 0]
    expect(rankConference([0, 3], tied)).toEqual([3, 0])
    tied.pointDiff = [0, 0, 0, 0, 0, 0]
    expect(rankConference([0, 3], { ...tied, coin: [0.9, 0, 0, 0.1, 0, 0] })).toEqual([0, 3])
  })
})
