import { describe, expect, it } from 'vitest'
import type { Shot } from '@/api/types'
import { CORNER_THREE_DEPTH, distance, periodLabel, periodOptions, shooters, zoneOf, zoneSplits } from './shots'

const shot = (x: number, y: number, points = 2, made = true, playerId = 'p1', player = 'A. Player'): Shot => ({
  id: `${x}-${y}-${points}`,
  teamId: '18',
  playerId,
  player,
  x,
  y,
  made,
  points,
  period: 1,
  clock: '10:00',
  description: null,
})

describe('shot zones', () => {
  it('measures from the basket', () => {
    expect(distance(shot(25, 5.25))).toBe(0)
    expect(distance(shot(25, 29))).toBeCloseTo(23.75)
  })

  it('sorts shots into the usual zones', () => {
    expect(zoneOf(shot(25, 6))).toBe('rim') // a layup
    expect(zoneOf(shot(20, 14))).toBe('paint') // a floater in the lane
    expect(zoneOf(shot(10, 15))).toBe('mid') // a long two from the wing
    expect(zoneOf(shot(2, 3, 3))).toBe('corner3')
    expect(zoneOf(shot(25, 30, 3))).toBe('arc3')
    expect(CORNER_THREE_DEPTH).toBeCloseTo(14.2, 1)
  })

  it('counts makes and attempts per zone', () => {
    const lines = zoneSplits([shot(25, 6), shot(25, 6.5, 2, false), shot(25, 30, 3)])
    expect(lines.find((l) => l.zone === 'rim')).toMatchObject({ made: 1, attempts: 2 })
    expect(lines.find((l) => l.zone === 'arc3')).toMatchObject({ made: 1, attempts: 1 })
    expect(lines.find((l) => l.zone === 'mid')).toMatchObject({ made: 0, attempts: 0 })
  })

  it('names quarters and overtimes', () => {
    expect([1, 4, 5, 6].map(periodLabel)).toEqual(['Q1', 'Q4', 'OT', '2OT'])
  })

  it('offers every quarter, and the overtimes played', () => {
    expect(periodOptions([1, 2]).map((o) => o.value)).toEqual(['all', '1', '2', '3', '4'])
    expect(periodOptions([6]).map((o) => o.label)).toEqual(['All', 'Q1', 'Q2', 'Q3', 'Q4', 'OT', '2OT'])
  })

  it('lists shooters by attempts', () => {
    const list = shooters([shot(1, 1, 2, true, 'b', 'B'), shot(1, 2, 2, true, 'a', 'A'), shot(1, 3, 2, true, 'b', 'B')])
    expect(list.map((p) => [p.name, p.attempts])).toEqual([
      ['B', 2],
      ['A', 1],
    ])
  })
})
