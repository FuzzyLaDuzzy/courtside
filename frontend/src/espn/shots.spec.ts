// The cases of backend/tests/test_shots.py that need no whole game (boxscore.spec.ts has the rest).
import { expect, it } from 'vitest'
import type { Shot } from '@/api/types'
import { espnFixture } from '@/test/espn'
import { mapShots } from './shots'

const distance = (shot: Shot) => Math.hypot(shot.x - 25, shot.y - 5.25) // from the basket

it('puts shots on the court where the lines say', () => {
  const shots = mapShots(espnFixture('summary_final'))
  expect(shots.every((s) => s.x >= 0 && s.x <= 50 && s.y >= 0)).toBe(true)
  // The three-point line is 22 ft from the basket in the corners and 23.75 ft elsewhere.
  expect(Math.min(...shots.filter((s) => s.points === 3).map(distance))).toBeGreaterThanOrEqual(21.5)
  expect(Math.max(...shots.filter((s) => s.points === 2 && s.y > 14).map(distance))).toBeLessThanOrEqual(24.5)
  // Layups and dunks are at the rim.
  expect(shots.some((s) => s.made && distance(s) < 3)).toBe(true)
})

it('names shooters even when the box score lacks them', () => {
  const raw = espnFixture('summary_final')
  const shots = mapShots(raw)
  expect(shots.every((s) => s.player)).toBe(true)
  const inBox = new Set<string>()
  for (const team of raw.boxscore.players) for (const group of team.statistics) for (const a of group.athletes) inBox.add(a.athlete.id)
  const missing = shots.filter((s) => !inBox.has(s.playerId!))
  expect(missing.some((s) => s.description!.startsWith(s.player!))).toBe(true)
  const blocked = missing.find((s) => (s.description ?? '').includes(' blocks '))!
  expect(blocked.description).toContain(`blocks ${blocked.player} 's`) // the shooter, not the blocker
  expect(shots.find((s) => inBox.has(s.playerId!))!.player).toBe('K. Towns') // the box score's short name
})

it('leaves out free throws and missing spots', () => {
  const play = {
    shootingPlay: true,
    pointsAttempted: 2,
    team: { id: '18' },
    period: { number: 1 },
    clock: { displayValue: '5:00' },
    text: 'Jalen Brunson makes 12-foot jumper',
    scoringPlay: true,
    id: '1',
  }
  const shots = mapShots({
    plays: [
      { ...play, coordinate: { x: 25, y: 8 } },
      { ...play, pointsAttempted: 1, coordinate: { x: -214748340, y: -214748365 } }, // free throw
      { ...play, coordinate: { x: -214748340, y: -214748365 } }, // no spot recorded
      { ...play, shootingPlay: false, coordinate: { x: 25, y: 8 } }, // not a shot
    ],
  })
  expect(shots).toHaveLength(1)
  expect(shots[0]!.player).toBe('Jalen Brunson')
  expect(shots[0]!.y).toBe(12.25) // feet from the baseline
  expect(shots[0]!.made).toBe(true)
})
