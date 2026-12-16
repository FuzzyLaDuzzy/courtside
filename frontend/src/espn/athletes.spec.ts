// The injury cases of backend/tests/test_injuries_series.py that need no whole game (boxscore.spec.ts
// has the rest), then backend/tests/test_athletes.py.
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { injuryLabel, mapGamelog, mapInjuries, mapOverview, mapProfile } from './athletes'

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

// ------------------------------------------------- the player page (backend/tests/test_athletes.py)

it('a player profile', () => {
  const profile = mapProfile(espnFixture('athlete'))!
  expect([profile.name, profile.jersey, profile.position, profile.positionAbbr]).toEqual(['Jalen Brunson', '11', 'Guard', 'G'])
  expect(profile.team?.abbreviation).toBe('NY')
  expect(profile.college).toBe('Villanova')
  expect(profile.headshot).toContain('w=520')
  expect(profile.status).toBe('Active')
  expect(profile.injury).toBeNull()
})

it('a profile with an injury and fields missing', () => {
  const raw = espnFixture('athlete')
  raw.athlete.injuries = [{ status: 'Out', details: { type: 'Ankle' } }]
  for (const key of ['team', 'college', 'headshot', 'position', 'displayHeight']) delete raw.athlete[key]
  const profile = mapProfile(raw)!
  expect(profile.injury).toBe('Out (Ankle)')
  expect([profile.team, profile.college, profile.headshot, profile.position, profile.height]).toEqual([null, null, null, null, null])
})

it("the season's and the career's averages", () => {
  const overview = mapOverview(espnFixture('athlete'), espnFixture('athlete_overview'))!
  expect(overview.season).toBe('2026-27')
  const avg = overview.averages!
  expect([avg.gamesPlayed, avg.points, avg.rebounds, avg.assists]).toEqual([19, 26.2, 3.1, 6.0])
  expect([avg.steals, avg.blocks, avg.minutes]).toEqual([0.8, 0.3, 34.8])
  expect([avg.fgPct, avg.tpPct, avg.ftPct]).toEqual([42.7, 38.5, 81.3])
  expect(overview.career?.gamesPlayed).toBe(580)
})

it('a profile without stats', () => {
  const overview = mapOverview(espnFixture('athlete'), {})!
  expect(overview.averages).toBeNull()
  expect(overview.career).toBeNull()
})

it('no athlete, no overview', () => {
  expect(mapOverview({}, espnFixture('athlete_overview'))).toBeNull()
})

it('the game log: newest first, without the preseason', () => {
  const games = mapGamelog(espnFixture('athlete_gamelog'))
  expect(games).toHaveLength(19)
  expect(new Set(games.map((g) => g.seasonType))).toEqual(new Set(['regular']))
  const dates = games.map((g) => g.date)
  expect(dates).toEqual([...dates].sort().reverse())

  const latest = games[0]!
  expect(latest.id).toBe('401909326')
  expect(latest.opponent?.abbreviation).toBe('MIA')
  expect(latest.home).toBe(true)
  expect([latest.result, latest.teamScore, latest.opponentScore]).toEqual(['L', 105, 108])
  expect(latest.note).toBe('NBA Cup - Group Play')
  const s = latest.stats
  expect([s.minutes, s.points, s.fgm, s.fga, s.reb, s.ast, s.stl]).toEqual([40, 27, 8, 19, 3, 8, 3])
})

it('the game log falls back to the preseason when there is nothing else', () => {
  const raw = espnFixture('athlete_gamelog')
  raw.seasonTypes = raw.seasonTypes.filter((s: { displayName: string }) => s.displayName.includes('Preseason'))
  const games = mapGamelog(raw)
  expect(games.length).toBeGreaterThan(0)
  expect(new Set(games.map((g) => g.seasonType))).toEqual(new Set(['preseason']))
})

it('the game log survives garbage', () => {
  expect(mapGamelog({})).toEqual([])
  expect(mapGamelog(null)).toEqual([])
  expect(mapGamelog({ seasonTypes: [{ categories: [{ events: [{ eventId: '1', stats: [] }] }] }] })).toEqual([])
})
