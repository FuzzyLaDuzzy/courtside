// The cases of backend/tests/test_injuries_series.py that need no whole game (boxscore.spec.ts has the rest).
import { expect, it } from 'vitest'
import { injuryLabel, mapInjuries } from './athletes'

it('drops injury entries without a player or a status', () => {
  const report = mapInjuries({
    injuries: [
      {
        team: { id: '18' },
        injuries: [
          { status: 'Out', athlete: { displayName: 'No Id' } },
          { athlete: { id: '1', shortName: 'N. Status' } },
          { status: 'Day-To-Day', athlete: { id: '2', shortName: 'A. Player' } },
        ],
      },
    ],
  })
  expect(report[0]!.players.map((p) => [p.id, p.injury])).toEqual([['2', 'Day-To-Day']])
  expect(injuryLabel({ status: 'Out' })).toBe('Out')
  expect(injuryLabel({ status: 'Out', details: { type: 'Groin' } })).toBe('Out (Groin)')
})
