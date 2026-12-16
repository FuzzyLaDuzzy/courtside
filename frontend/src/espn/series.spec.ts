// The cases of backend/tests/test_injuries_series.py that need no whole game (boxscore.spec.ts has the rest).
import { expect, it } from 'vitest'
import { mapSeasonSeries } from './series'

it('drops series games without a date', () => {
  // The app formats every meeting's date: a game ESPN sends without one can't be shown.
  const teams = [
    { homeAway: 'away', team: { id: '14' } },
    { homeAway: 'home', team: { id: '18' } },
  ]
  const series = mapSeasonSeries({
    seasonseries: [
      {
        summary: 'Series tied 0-0',
        events: [
          { id: '1', competitors: teams },
          { id: '2', date: '2027-01-05T00:30Z', competitors: teams },
        ],
      },
    ],
  })
  expect(series[0]!.games.map((g) => g.id)).toEqual(['2'])
})
