import { describe, expect, it } from 'vitest'
import type { GameState, GameSummary, SeasonSimInput } from '@/api/types'
import { canPick, modelChance, openDays, parsePicks, type Pick, type Picks, pickRecord, updatePicks } from './picks'

const NOW = Date.parse('2026-12-29T18:00:00Z')
const game = (id: string, state: GameState, { away = null, home = null, date = '2026-12-30T00:00:00Z' }: { away?: number | null; home?: number | null; date?: string | null } = {}) =>
  ({ id, date, status: { state }, away: { team: { id: 'A' }, score: away }, home: { team: { id: 'H' }, score: home } }) as unknown as GameSummary
const pick = (over: Partial<Pick> = {}): Pick => ({ day: '20261229', side: 'home', model: null, winner: null, ...over })
/** Two even teams: only home court separates them. */
const input = {
  teams: ['A', 'H'].map((id) => ({ team: { id }, rating: 0, uncertainty: 0 })),
  homeCourt: 2.5,
  gameSd: 12,
} as unknown as SeasonSimInput

describe('picks', () => {
  it('are open until tip-off', () => {
    expect(canPick(game('1', 'pre'), NOW)).toBe(true)
    expect(canPick(game('1', 'pre', { date: '2026-12-29T18:00:00Z' }), NOW)).toBe(false)
    expect(canPick(game('1', 'pre', { date: null }), NOW)).toBe(false)
    expect(canPick(game('1', 'in'), NOW)).toBe(false)
    expect(canPick(game('1', 'postponed'), NOW)).toBe(false)
  })

  it("the model's chance, or none for teams it doesn't know (an all-star game)", () => {
    expect(modelChance(input, game('1', 'pre'))).toBeCloseTo(0.58, 2)
    expect(modelChance({ ...input, teams: input.teams.slice(1) }, game('1', 'pre'))).toBeNull()
    expect(modelChance(null, game('1', 'pre'))).toBeNull()
  })

  it('take the model with them until tip-off, and then keep what it said', () => {
    const before = updatePicks({ 1: pick() }, [game('1', 'pre')], input, NOW)
    expect(before[1]!.model).toBeCloseTo(0.58, 2)
    const later = { ...input, homeCourt: 20 }
    expect(updatePicks(before, [game('1', 'in')], later, NOW)).toBe(before)
    expect(updatePicks({ 1: pick() }, [game('1', 'in')], input, NOW)[1]!.model).toBeNull() // too late to ask
  })

  it('are settled by the final score, once', () => {
    const picks = { 1: pick(), 2: pick(), 3: pick() }
    const settled = updatePicks(picks, [game('1', 'post', { away: 99, home: 101 }), game('2', 'post', { away: 101, home: 99 }), game('3', 'in', { away: 1, home: 0 })], null, NOW)
    expect(Object.values(settled).map((p) => p.winner)).toEqual(['home', 'away', null])
    expect(picks[1].winner).toBeNull()
    expect(updatePicks(settled, [game('1', 'post', { away: 99, home: 101 })], null, NOW)).toBe(settled)
  })

  it("don't count when the game isn't played", () => {
    expect(updatePicks({ 1: pick(), 2: pick(), 3: pick() }, [game('1', 'postponed'), game('2', 'canceled')], null, NOW)).toEqual({ 3: pick() })
  })

  it("add up to your record and the model's, this season only", () => {
    const picks: Picks = {
      1: pick({ winner: 'home', model: 0.7 }), // both right
      2: pick({ side: 'away', winner: 'home', model: 0.6 }), // the model right
      3: pick({ winner: 'home', model: 0.4 }), // you right
      4: pick({ winner: 'away' }), // the model had no say
      5: pick(), // not over
      6: pick({ winner: 'home', model: 0.9, day: '20260310' }), // last season
    }
    expect(pickRecord(picks, 2027)).toEqual({ you: { won: 2, lost: 2 }, model: { won: 2, lost: 1 } })
  })

  it('days to look up: with a pick that has no result, not in the future', () => {
    const picks: Picks = { 1: pick({ day: '20261227' }), 2: pick({ day: '20261227' }), 3: pick({ day: '20261228', winner: 'home' }), 4: pick(), 5: pick({ day: '20261230' }) }
    expect(openDays(picks, '20261229')).toEqual(['20261227', '20261229'])
  })

  it('are read back from the device, whatever is there', () => {
    const picks: Picks = { 401: pick({ model: 0.6, winner: 'away' }) }
    expect(parsePicks(JSON.stringify(picks))).toEqual(picks)
    expect(parsePicks(null)).toEqual({})
    expect(parsePicks('{nope')).toEqual({})
    expect(parsePicks('[1]')).toEqual({})
    expect(parsePicks(JSON.stringify({ a: null, b: pick({ day: 'x' }), c: { ...pick(), side: 'both' }, d: { ...pick(), model: 7, winner: 1 } }))).toEqual({ d: pick() })
  })
})
