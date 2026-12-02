import { describe, expect, it } from 'vitest'
import type { GameRating, GameSummary, Run } from '@/api/types'
import { cardFlair, comebackLine, runLine } from './flow'

const team = (id: string) => ({ id, abbreviation: id === '18' ? 'NY' : 'MIA', name: '', displayName: '', location: null, color: null, altColor: null, logo: null, logoDark: null })
const game = (state: 'pre' | 'in' | 'post', homeWon?: boolean) =>
  ({
    id: '1',
    status: { state, period: 4, clock: '2:00', detail: null, completed: state === 'post', phase: null },
    home: { team: team('18'), homeAway: 'home', score: 100, winner: homeWon ?? null, record: null, linescores: [], leader: null },
    away: { team: team('14'), homeAway: 'away', score: 98, winner: homeWon == null ? null : !homeWon, record: null, linescores: [], leader: null },
  }) as unknown as GameSummary

const run = (over: Partial<Run> = {}): Run => ({
  teamId: '14',
  points: 12,
  allowed: 2,
  startElapsed: 1500,
  endElapsed: 1700,
  startPeriod: 3,
  startClock: '7:41',
  endPeriod: 3,
  endClock: '4:05',
  homeBefore: 60,
  awayBefore: 55,
  homeAfter: 62,
  awayAfter: 67,
  ongoing: false,
  ...over,
})
const rating = (over: Partial<GameRating> = {}): GameRating => ({
  gameId: '1',
  final: true,
  score: 8.8,
  label: 'Instant classic',
  tags: [],
  leadChanges: 4,
  winnerLowest: 0.3,
  closeLate: false,
  currentRun: null,
  ...over,
})

describe('runs in words', () => {
  it('names the team, the score, when, and how the lead moved for that team', () => {
    expect(runLine(run(), game('post'))).toMatchObject({
      title: 'MIA 12–2 run',
      score: '12–2',
      when: 'Q3 7:41–4:05',
      swing: 'down 5 → up 5',
    })
  })

  it('spans a break between quarters, and says when a live one started', () => {
    expect(runLine(run({ endPeriod: 4, endClock: '10:30' }), game('post')).when).toBe('Q3 7:41–Q4 10:30')
    expect(runLine(run({ ongoing: true }), game('in')).when).toBe('since Q3 7:41')
    expect(runLine(run({ teamId: '18', homeBefore: 50, awayBefore: 50, homeAfter: 60, awayAfter: 50 }), game('post')).swing).toBe(
      'tied → up 10',
    )
  })
})

describe('what a card on Scores calls out', () => {
  it('a great finished game', () => {
    expect(cardFlair(game('post'), rating())).toEqual({ kind: 'rating', label: 'Instant classic', score: 8.8 })
    expect(cardFlair(game('post'), rating({ score: 5.2, label: 'Good game' }))).toBeNull() // only the best
  })

  it('a run still going, or a close finish coming, while live', () => {
    expect(cardFlair(game('in'), rating({ final: false, score: null, currentRun: run({ ongoing: true }) }))).toEqual({
      kind: 'run',
      label: 'MIA 12–2 run',
    })
    expect(cardFlair(game('in'), rating({ final: false, score: null, closeLate: true }))).toEqual({ kind: 'close', label: 'Close game' })
  })

  it("never what contradicts the card's own status", () => {
    expect(cardFlair(game('in'), rating())).toBeNull() // a final rating on a card still showing live
    expect(cardFlair(game('pre'), rating())).toBeNull()
    expect(cardFlair(game('post'), null)).toBeNull()
  })
})

describe('comebacks', () => {
  it('says who came back and from how low', () => {
    expect(comebackLine(game('post', true), rating({ winnerLowest: 0.061 }))).toBe('NY won after its chances dropped to 6%')
    expect(comebackLine(game('post', true), rating({ winnerLowest: 0.4 }))).toBeNull()
  })
})
