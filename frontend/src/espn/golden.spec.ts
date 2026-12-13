// The server's own output for recorded ESPN responses (written by backend/tests/espn_golden.py):
// the app's mappers must give exactly the same JSON, or a screen would change depending on who asked ESPN.
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapGameDetail } from './boxscore'
import { mapCalendar, mapScoreboard } from './mappers'

interface Golden {
  fixture: string
  mapper: 'scoreboard' | 'calendar' | 'game'
  args: string[]
  output: unknown
}

const goldens = import.meta.glob<Golden>('./golden/*.json', { eager: true, import: 'default' })

const MAPPERS: Record<Golden['mapper'], (raw: unknown, args: string[]) => unknown> = {
  scoreboard: (raw, args) => mapScoreboard(raw, args[0]!),
  calendar: (raw) => mapCalendar(raw),
  game: (raw) => mapGameDetail(raw),
}

it.each(Object.entries(goldens))('%s matches the server', (_, golden) => {
  expect(MAPPERS[golden.mapper](espnFixture(golden.fixture), golden.args)).toEqual(golden.output)
})

it('covers every golden file the server wrote', () => {
  expect(Object.keys(goldens)).toHaveLength(7)
})
