import { describe, expect, it } from 'vitest'
import { makeGame, makeTeam } from '@/test/factories'
import { pollInterval, sortGames } from './games'

const NOW = Date.parse('2026-11-28T20:00:00Z')

describe('sortGames', () => {
  const early = makeGame({ id: 'early', date: '2026-11-28T22:00:00Z' })
  const late = makeGame({ id: 'late', date: '2026-11-29T02:00:00Z' })
  const live = makeGame({ id: 'live', date: '2026-11-29T03:00:00Z', status: { state: 'in', period: 1 } })
  const final = makeGame({ id: 'final', date: '2026-11-28T17:00:00Z', status: { state: 'post', period: 4 } })
  const postponed = makeGame({ id: 'ppd', status: { state: 'postponed' } })

  it('orders live, upcoming by time, final, then postponed', () => {
    const order = sortGames([postponed, final, late, live, early]).map((g) => g.id)
    expect(order).toEqual(['live', 'early', 'late', 'final', 'ppd'])
  })

  it('puts favorite teams first', () => {
    const fav = makeGame({
      id: 'fav',
      date: '2026-11-29T04:00:00Z',
      home: { ...late.home, team: makeTeam({ id: '2', abbreviation: 'BOS' }) },
    })
    const order = sortGames([live, early, fav], new Set(['2'])).map((g) => g.id)
    expect(order[0]).toBe('fav')
  })

  it('does not mutate the input', () => {
    const input = [late, early]
    sortGames(input)
    expect(input.map((g) => g.id)).toEqual(['late', 'early'])
  })
})

describe('pollInterval', () => {
  it('polls fast while any game is live', () => {
    expect(pollInterval([makeGame({ status: { state: 'in' } })], NOW)).toBe(30_000)
  })

  it('polls fast just before tip-off', () => {
    expect(pollInterval([makeGame({ date: '2026-11-28T20:10:00Z' })], NOW)).toBe(30_000)
  })

  it('polls slowly while games are hours away', () => {
    expect(pollInterval([makeGame({ date: '2026-11-28T23:00:00Z' })], NOW)).toBe(300_000)
  })

  it('stops once everything is final', () => {
    expect(pollInterval([makeGame({ status: { state: 'post' } })], NOW)).toBeNull()
    expect(pollInterval([], NOW)).toBeNull()
  })

  it('does not hammer a game stuck in "pre" long after its tip-off', () => {
    expect(pollInterval([makeGame({ date: '2026-11-28T12:00:00Z' })], NOW)).toBe(300_000)
  })
})
