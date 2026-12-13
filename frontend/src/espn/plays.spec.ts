// The cases of backend/tests/test_plays.py that need no whole game (boxscore.spec.ts has the rest).
import { expect, it } from 'vitest'
import { mapPlays } from './plays'

function play(id: string, text: string | null, away: number | null, home: number | null, team: string | null = '18') {
  const raw: Record<string, unknown> = { id, period: { number: 4 }, clock: { displayValue: '0.0' } }
  if (text !== null) raw.text = text
  if (away !== null) Object.assign(raw, { awayScore: away, homeScore: home })
  if (team) raw.team = { id: team }
  return raw
}

it('cleans up messy plays', () => {
  const plays = mapPlays({
    plays: [
      play('1', 'Tyler Nickel bad pass\nturnover  (Davion Mitchell steals)', 41, 25),
      play('2', null, 41, 25), // nothing to show
      play('3', 'Davion Mitchell makes layup', null, null, '14'), // scores missing
      play('4', 'End of the 4th Quarter', 43, 25, null),
    ],
  })
  expect(plays.map((p) => p.id)).toEqual(['1', '3', '4'])
  expect(plays[0]!.text).toBe('Tyler Nickel bad pass turnover (Davion Mitchell steals)')
  expect([plays[1]!.awayScore, plays[1]!.homeScore]).toEqual([41, 25]) // the previous play's score
  expect(plays[2]!.teamId).toBeNull()
})
