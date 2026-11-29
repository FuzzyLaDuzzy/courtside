import { describe, expect, it } from 'vitest'
import { makeGame } from '@/test/factories'
import { gameStatusView, periodLabel } from './gameStatus'

const DAY = '20261128'

describe('periodLabel', () => {
  it.each([
    [0, ''],
    [1, 'Q1'],
    [4, 'Q4'],
    [5, 'OT'],
    [6, '2OT'],
    [7, '3OT'],
  ])('%i -> %s', (period, label) => {
    expect(periodLabel(period)).toBe(label)
  })
})

describe('gameStatusView', () => {
  it('live game shows quarter and clock', () => {
    const game = makeGame({ status: { state: 'in', period: 3, clock: '5:42' } })
    expect(gameStatusView(game, DAY)).toEqual({ label: 'Q3 5:42', tone: 'live' })
  })

  it('drops a zero clock', () => {
    const game = makeGame({ status: { state: 'in', period: 2, clock: '0.0' } })
    expect(gameStatusView(game, DAY).label).toBe('Q2')
  })

  it('halftime and end of period', () => {
    expect(gameStatusView(makeGame({ status: { state: 'in', period: 2, phase: 'halftime' } }), DAY).label).toBe(
      'Half',
    )
    expect(gameStatusView(makeGame({ status: { state: 'in', period: 3, phase: 'end_period' } }), DAY).label).toBe(
      'End Q3',
    )
  })

  it('overtime live and final', () => {
    expect(gameStatusView(makeGame({ status: { state: 'in', period: 5, clock: '1:12' } }), DAY).label).toBe(
      'OT 1:12',
    )
    expect(gameStatusView(makeGame({ status: { state: 'post', period: 4 } }), DAY).label).toBe('Final')
    expect(gameStatusView(makeGame({ status: { state: 'post', period: 6 } }), DAY).label).toBe('Final/2OT')
  })

  it('upcoming shows local tip-off', () => {
    const game = makeGame({ date: '2026-11-29T01:00:00Z' })
    expect(gameStatusView(game, DAY, { timeZone: 'America/Chicago', locale: 'en-US' })).toEqual({
      label: '7:00 PM',
      tone: 'upcoming',
    })
  })

  it('postponed, canceled and missing dates', () => {
    expect(gameStatusView(makeGame({ status: { state: 'postponed' } }), DAY).tone).toBe('alert')
    expect(gameStatusView(makeGame({ status: { state: 'canceled' } }), DAY).label).toBe('Canceled')
    expect(gameStatusView(makeGame({ date: null }), DAY).label).toBe('TBD')
  })
})
