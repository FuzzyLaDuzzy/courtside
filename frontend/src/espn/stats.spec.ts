// The stat-line case of backend/tests/test_boxscore.py.
import { expect, it } from 'vitest'
import { statLine } from './stats'

it('tolerates short and odd rows', () => {
  const line = statLine(['minutes', 'points', 'fieldGoalsMade-fieldGoalsAttempted'], ['--', '12'])
  expect(line).not.toBeNull()
  expect([line!.minutes, line!.points, line!.fgm]).toEqual([null, 12, null])
  expect(statLine(['unknownKey'], ['5'])).toBeNull()
  expect(statLine([], [])).toBeNull()
})
