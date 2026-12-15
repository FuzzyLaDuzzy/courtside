// backend/tests/test_leaders.py (its endpoint case is an API test: src/api/index.spec.ts).
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapLeaders } from './leaders'

it('categories in display order, with their labels', () => {
  const leaders = mapLeaders(espnFixture('leaders'))
  // PER is not a category we show
  expect(leaders.categories.map((c) => c.key)).toEqual(['points', 'rebounds', 'assists', 'steals', 'blocks', 'threes', 'fgPct'])
  const points = leaders.categories[0]!
  expect([points.label, points.title]).toEqual(['PTS', 'Points per game'])
  expect(points.leaders.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5])
})

it("a leader's name, team, value and headshot", () => {
  const leaders = mapLeaders(espnFixture('leaders')).categories[0]!.leaders
  const top = leaders[0]!
  expect(top.name).toBe('Luka Doncic')
  expect(top.team?.abbreviation).toBe('LAL')
  expect(top.value).toBeGreaterThan(30)
  expect(top.displayValue).toBe('36.3')
  expect(top.headshot).toContain('w=160')
  const values = leaders.map((e) => e.value!)
  expect(values).toEqual([...values].sort((a, b) => b - a))
})

it('leaders survive garbage', () => {
  expect(mapLeaders({}).categories).toEqual([])
  const raw = espnFixture('leaders')
  raw.leaders.categories[0].leaders = [null, { athlete: {} }, 'x']
  expect(mapLeaders(raw).categories[0]!.key).toBe('rebounds') // the emptied category is dropped
})

it('fraction percentages become 0 to 100', () => {
  const raw = {
    leaders: {
      categories: [
        {
          name: '3PointPct',
          leaders: [
            { displayValue: '0.6', value: 0.625, athlete: { id: '1', displayName: 'A' } },
            { displayValue: '48.8', value: 48.78, athlete: { id: '2', displayName: 'B' } },
          ],
        },
      ],
    },
  }
  expect(mapLeaders(raw).categories[0]!.leaders.map((e) => [e.value, e.displayValue])).toEqual([
    [62.5, '62.5'],
    [48.78, '48.8'],
  ])
})

it('writes a tie the way Python does', () => {
  // Python's f"{62.25:.1f}" is "62.2" (an exact tie goes to the even digit); (62.25).toFixed(1) is "62.3".
  const raw = { leaders: { categories: [{ name: '3PointPct', leaders: [{ displayValue: '62.3', value: 62.25, athlete: { id: '1', displayName: 'A' } }] }] } }
  expect(mapLeaders(raw).categories[0]!.leaders[0]!.displayValue).toBe('62.2')
})
