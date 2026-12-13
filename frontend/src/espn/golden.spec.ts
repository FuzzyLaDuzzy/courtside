// The server's own output for recorded ESPN responses (written by backend/tests/espn_golden.py):
// the app's mappers must give exactly the same JSON, or a screen would change depending on who asked ESPN.
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapCalendar, mapScoreboard } from './mappers'

interface Golden {
  fixture: string
  mapper: 'scoreboard' | 'calendar'
  args: string[]
  output: unknown
}

const goldens = import.meta.glob<Golden>('./golden/*.json', { eager: true, import: 'default' })

it.each(Object.entries(goldens))('%s matches the server', (_, golden) => {
  const raw = espnFixture(golden.fixture)
  const output = golden.mapper === 'scoreboard' ? mapScoreboard(raw, golden.args[0]!) : mapCalendar(raw)
  expect(output).toEqual(golden.output)
})

it('covers every golden file the server wrote', () => {
  expect(Object.keys(goldens)).toHaveLength(4)
})
