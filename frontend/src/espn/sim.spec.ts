// The win-probability cases of backend/tests/test_sim.py (the season sims stay on the server).
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { clockSeconds, mapWinProbability, periodStart } from './sim'

it.each([
  [1, 0],
  [2, 720],
  [4, 2160],
  [5, 2880],
  [6, 3180],
])('period %i starts %i seconds in', (period, start) => {
  expect(periodStart(period)).toBe(start)
})

it('reads game clocks', () => {
  expect(clockSeconds('11:44')).toBe(704)
  expect(clockSeconds('45.2')).toBeCloseTo(45.2)
  expect(clockSeconds('')).toBeNull()
  expect(clockSeconds('oops')).toBeNull()
})

it('follows the win probability through the play-by-play', () => {
  const final = mapWinProbability(espnFixture('summary_final'))
  expect(final).not.toBeNull()
  const points = final!.points
  expect([points[0]!.elapsed, points.at(-1)!.elapsed]).toEqual([0, 2880])
  expect(points.every((p, i) => i === 0 || points[i - 1]!.elapsed <= p.elapsed)).toBe(true)
  expect(points.at(-1)!.home).toBe(0) // the Knicks lost
  expect([points.at(-1)!.awayScore, points.at(-1)!.homeScore]).toEqual([108, 105])
  expect(points.length).toBeLessThanOrEqual(400)

  const live = mapWinProbability(espnFixture('summary_live'))
  expect(live!.points.at(-1)!.period).toBe(1)

  const pre = mapWinProbability(espnFixture('summary_pre'))
  expect(pre!.points).toEqual([])
  expect(pre!.pregameHome).toBeCloseTo(0.546)
})
