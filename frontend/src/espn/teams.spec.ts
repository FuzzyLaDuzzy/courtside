// backend/tests/test_teams.py (its standings maths is in standingsCalc.spec.ts).
import { expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapDivisions, mapPlayerSearch, mapSchedule, mapStandings, mapTeamList, mapTeamOverview } from './teams'

it('reads each team\'s division', () => {
  const divisions = mapDivisions(espnFixture('standings_divisions'))
  expect(divisions.size).toBe(30)
  expect(divisions.get('18')).toBe('Atlantic')
  expect(mapDivisions({})).toEqual(new Map())
})

// ------------------------------------------------------------------------ team list

it('the team list has all 30 teams, sorted by name', () => {
  const teams = mapTeamList(espnFixture('teams'))
  expect(teams).toHaveLength(30)
  expect(teams[0]!.displayName).toBe('Atlanta Hawks')
  const names = teams.map((t) => t.displayName)
  expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
  expect(teams.every((t) => t.logo?.includes('combiner'))).toBe(true)
})

it('the team list leaves out All-Star and inactive teams', () => {
  const raw = structuredClone(espnFixture('teams')) as { sports: { leagues: { teams: unknown[] }[] }[] }
  const league = raw.sports[0]!.leagues[0]!
  league.teams.push({ team: { id: '31', abbreviation: 'EAST', displayName: 'Team East', isAllStar: true } })
  league.teams.push({ team: { id: '32', abbreviation: 'OLD', displayName: 'Old Team', isActive: false } })
  expect(mapTeamList(raw)).toHaveLength(30)
  expect(mapTeamList({})).toEqual([])
})

// -------------------------------------------------------------------- team overview

it('a team: record, standing, venue, coach, and the roster by last name', () => {
  const overview = mapTeamOverview(espnFixture('team'), espnFixture('team_roster'))!
  expect(overview.team.displayName).toBe('New York Knicks')
  const { overall, home, road, wins, losses } = overview.record
  expect([overall, home, road]).toEqual(['12-7', '7-4', '5-3'])
  expect([wins, losses]).toEqual([12, 7])
  expect(overview.standing).toBe('2nd in Atlantic Division')
  expect(overview.venue).toBe('Madison Square Garden')
  expect(overview.coach).toBe('Mike Brown')
  expect(overview.roster).toHaveLength(6)
  const lastNames = overview.roster.map((p) => p.name.split(' ').at(-1)!)
  expect(lastNames).toEqual([...lastNames].sort())
  const player = overview.roster[0]!
  expect(player.headshot).toContain('w=160')
  expect(player.position && player.height && player.age).toBeTruthy()
})

it("a team's standing comes from the roster first", () => {
  // ESPN's team address writes some standing lines wrongly ("5th in Eastern Conference Division");
  // the roster's, like the schedule's, names the division.
  const team = espnFixture('team')
  team.team.standingSummary = '5th in Eastern Conference Division'
  const roster = espnFixture('team_roster')
  roster.team = { ...roster.team, standingSummary: '2nd in Southeast Division' }
  expect(mapTeamOverview(team, roster)!.standing).toBe('2nd in Southeast Division')
  expect(mapTeamOverview(team, {})!.standing).toBe('5th in Eastern Conference Division')
})

it('a team without a roster or extras', () => {
  const raw = espnFixture('team')
  for (const key of ['record', 'standingSummary', 'franchise']) delete raw.team[key]
  const overview = mapTeamOverview(raw, {})!
  expect(overview.roster).toEqual([])
  expect(overview.coach).toBeNull()
  expect(overview.record.overall).toBeNull()
  expect(overview.venue).toBeNull()
  expect(mapTeamOverview({}, {})).toBeNull()
})

it('reads a roster grouped by position', () => {
  const flat = espnFixture('team_roster')
  const grouped = { athletes: [{ position: 'guards', items: flat.athletes.slice(0, 2) }, { items: flat.athletes.slice(2) }] }
  expect(mapTeamOverview(espnFixture('team'), grouped)!.roster).toHaveLength(6)
})

it("shows a rostered player's injury", () => {
  const roster = espnFixture('team_roster')
  roster.athletes[0].injuries = [{ status: 'Day-To-Day' }]
  expect(mapTeamOverview(espnFixture('team'), roster)!.roster.some((p) => p.injury === 'Day-To-Day')).toBe(true)
})

// ------------------------------------------------------------------------- schedule

it('a schedule reads score objects and runs in date order', () => {
  const games = mapSchedule(espnFixture('team_schedule'), {})
  expect(games).toHaveLength(14)
  const dates = games.map((g) => g.date)
  expect(dates).toEqual([...dates].sort())
  const final = games.filter((g) => g.status.state === 'post').at(-1)!
  expect([final.away.team.abbreviation, final.away.score, final.home.score]).toEqual(['MIA', 108, 105])
  expect(final.away.winner).toBe(true)
  expect(games.find((g) => g.status.state === 'pre')!.home.score).toBeNull()
})

it('merges schedules and drops repeats', () => {
  const raw = espnFixture('team_schedule')
  expect(mapSchedule(raw, raw, {}, null)).toHaveLength(14)
})

// ------------------------------------------------------------------------ standings

it('standings: East then West, each in seed order', () => {
  const [season, conferences] = mapStandings(espnFixture('standings'))
  expect(season).toBe('2026-27')
  expect(conferences.map((c) => c.shortName)).toEqual(['East', 'West'])
  const east = conferences[0]!
  expect(east.entries).toHaveLength(15)
  expect(east.entries.map((e) => e.seed)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
  const leader = east.entries[0]!
  expect([leader.team.abbreviation, leader.wins, leader.losses, leader.gamesBehind]).toEqual(['PHI', 16, 4, 0])
  expect([leader.streak, leader.lastTen]).toEqual(['W2', '8-2'])
})

it('works out win percentage and games behind as ESPN does', () => {
  const raw = espnFixture('standings')
  const upstream = new Map<string, [number, number]>()
  for (const child of raw.children)
    for (const entry of child.standings.entries) {
      const stats = Object.fromEntries(entry.stats.filter((s: object) => 'name' in s).map((s: { name: string; value?: number }) => [s.name, s.value]))
      upstream.set(entry.team.abbreviation, [stats.winPercent, stats.gamesBehind])
    }
  for (const conference of mapStandings(raw)[1])
    for (const entry of conference.entries) {
      const [pct, gb] = upstream.get(entry.team.abbreviation)!
      expect(Math.abs(entry.winPct! - pct), entry.team.abbreviation).toBeLessThanOrEqual(0.0006)
      expect(entry.gamesBehind, entry.team.abbreviation).toBeCloseTo(gb)
    }
})

it('standings survive garbage', () => {
  expect(mapStandings({})).toEqual([null, []])
  const [, conferences] = mapStandings({ children: [{ name: 'Eastern Conference', standings: { entries: [null, {}] } }] })
  expect(conferences[0]!.entries).toEqual([])
})

// --------------------------------------------------------------------------- search

it('finds players with their team, position and headshot', () => {
  const hits = mapPlayerSearch(espnFixture('search_players'))
  expect(hits.slice(0, 2).map((h) => h.name)).toEqual(['LeBron James', 'Yaxel Lendeborg'])
  const lebron = hits[0]!
  expect(lebron.team?.abbreviation).toBe('PHI')
  expect(lebron.position).toBe('F')
  expect(lebron.headshot).toContain('w=160')
  expect(lebron.active).toBe(true)
})

it('search skips non-players and garbage', () => {
  expect(mapPlayerSearch({ items: [{ id: '1', type: 'team', displayName: 'Knicks' }, { type: 'player' }, null, 'x'] })).toEqual([])
  expect(mapPlayerSearch(null)).toEqual([])
})

it('drops placeholder positions', () => {
  const [hit] = mapPlayerSearch({ items: [{ id: '9', type: 'player', displayName: 'Free Agent', position: { abbreviation: 'NA' } }] })
  expect(hit!.position).toBeNull()
  expect(hit!.team).toBeNull()
})
