import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSaved } from '@/lib/savedData'
import { closeDeep, espnFixture, monthOf } from '@/test/espn'
import { espnStory } from '@/test/news'
import backtestGolden from '@/espn/golden/backtest.json'
import calendarGolden from '@/espn/golden/calendar.json'
import gameGolden from '@/espn/golden/game_final.json'
import finalGolden from '@/espn/golden/scoreboard_final.json'
import seasonInputGolden from '@/espn/golden/season_input.json'
import { api } from '.'

const SERVER_DAY = { date: '20261127', games: [{ id: 'from-server' }] }

type Answer = Response | Error
const ESPN_HOST = /^https:\/\/(site|site\.web|sports\.core|content\.core)\.api\.espn\.com\//

/**
 * Stub fetch: ESPN and the server each answer in turn from their own list (the last answer
 * repeats). ESPN may instead answer by address, for screens that make several requests at once.
 */
function stubFetch({ espn, server = [new Response(JSON.stringify(SERVER_DAY))] }: { espn: Answer[] | ((url: string) => Answer); server?: Answer[] }) {
  const calls = { espn: [] as string[], server: [] as string[] }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const [who, answers] = ESPN_HOST.test(url) ? (['espn', espn] as const) : (['server', server] as const)
      const answer = typeof answers === 'function' ? answers(url) : answers[Math.min(calls[who].length, answers.length - 1)]!
      calls[who].push(url)
      if (answer instanceof Error) throw answer
      return answer.clone()
    }),
  )
  return calls
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** ESPN answering by address: a recorded fixture by name, or a given answer; 404 anywhere else. */
const espnAt =
  (answers: Record<string, Answer | string>) =>
  (url: string): Answer => {
    const answer = answers[url]
    return typeof answer === 'string' ? json(espnFixture(answer)) : (answer ?? json({}, 404))
  }

afterEach(() => vi.unstubAllGlobals())

describe('scores', () => {
  it('gets a day of scores from ESPN', async () => {
    const calls = stubFetch({ espn: [json(espnFixture('scoreboard_final'))] })
    await expect(api.scoreboard('20261127')).resolves.toEqual(finalGolden.output)
    expect(calls.espn).toEqual(['https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261127'])
    expect(calls.server).toEqual([])
  })

  it('asks the server when ESPN fails', async () => {
    const calls = stubFetch({ espn: [json({}, 503)] })
    await expect(api.scoreboard('20261127')).resolves.toEqual(SERVER_DAY)
    expect(calls.espn).toHaveLength(2)
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/scoreboard\?date=20261127$/)
  })

  it('asks the server when ESPN cannot be reached', async () => {
    const calls = stubFetch({ espn: [new TypeError('Failed to fetch')] })
    await expect(api.scoreboard('20261127')).resolves.toEqual(SERVER_DAY)
    expect(calls.server).toHaveLength(1)
  })

  it('does not ask the server when ESPN has no such day', async () => {
    const calls = stubFetch({ espn: [json({}, 404)] })
    await expect(api.scoreboard('20261127')).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls.server).toEqual([])
  })

  it('reports offline after one server try when nothing can be reached', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const calls = stubFetch({ espn: [new TypeError('Failed to fetch')], server: [new TypeError('Failed to fetch')] })
    await expect(api.scoreboard('20261127')).rejects.toMatchObject({ kind: 'offline' })
    expect(calls.server).toHaveLength(1)
  })

  it('does not ask the server for a request the screen cancelled', async () => {
    const controller = new AbortController()
    const calls = stubFetch({ espn: [json(espnFixture('scoreboard_final'))] })
    controller.abort()
    await expect(api.scoreboard('20261127', { signal: controller.signal })).rejects.toBeDefined()
    expect(calls.server).toEqual([])
  })
})

it('gets the game-day calendar from ESPN', async () => {
  const calls = stubFetch({ espn: [json(espnFixture('scoreboard_live'))] })
  await expect(api.calendar()).resolves.toEqual(calendarGolden.output)
  expect(calls.espn).toEqual(['https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard'])
  expect(calls.server).toEqual([])
})

describe('a game', () => {
  const GAME = '401909326'
  const SERVER_GAME = { game: { id: 'from-server' } }

  it('comes from ESPN', async () => {
    const calls = stubFetch({ espn: [json(espnFixture('summary_final'))] })
    await expect(api.game(GAME)).resolves.toEqual(gameGolden.output)
    expect(calls.espn).toEqual([`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${GAME}`])
    expect(calls.server).toEqual([])
  })

  it('comes from the server when ESPN fails', async () => {
    const calls = stubFetch({ espn: [json({}, 503)], server: [json(SERVER_GAME)] })
    await expect(api.game(GAME)).resolves.toEqual(SERVER_GAME)
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(new RegExp(`/api/games/${GAME}$`))
  })

  it('is not asked of the server when ESPN does not know it', async () => {
    const calls = stubFetch({ espn: [json({}, 404)] })
    await expect(api.game(GAME)).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls.espn).toHaveLength(1)
    expect(calls.server).toEqual([])
  })

  it('comes from the server when ESPN sends one it cannot read', async () => {
    const calls = stubFetch({ espn: [json({})], server: [json(SERVER_GAME)] })
    await expect(api.game(GAME)).resolves.toEqual(SERVER_GAME)
    expect(calls.server).toHaveLength(1)
  })

  it('is refreshed past the HTTP cache', async () => {
    stubFetch({ espn: [json(espnFixture('summary_live'))] })
    await api.game(GAME, { fresh: true })
    const [url, init] = vi.mocked(fetch).mock.calls[0]!
    expect(String(url)).toContain('/summary?event=')
    expect(init?.cache).toBe('no-cache')
  })
})

// The cases of backend/tests/test_api.py, for the screens the app now reads from ESPN itself.
describe('the everyday screens', () => {
  const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
  const WEB = 'https://site.web.api.espn.com/apis'
  const PLAYER = '3934672'
  const ATHLETE = `${WEB}/common/v3/sports/basketball/nba/athletes/${PLAYER}`
  const PLAYER_ANSWERS = { [ATHLETE]: 'athlete', [`${ATHLETE}/overview`]: 'athlete_overview', [`${ATHLETE}/gamelog`]: 'athlete_gamelog' }
  const TEAM_ANSWERS: Record<string, Answer | string> = {
    [`${SITE}/teams/18/`]: 'team', // with the slash: without it, ESPN sends no CORS header
    [`${SITE}/teams/18/roster`]: 'team_roster',
    [`${SITE}/teams/18/schedule`]: 'team_schedule',
    [`${SITE}/teams/18/schedule?seasontype=3`]: json({ events: [] }),
  }
  const sorted = (urls: string[]) => [...urls].sort()

  it('gets a player from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt(PLAYER_ANSWERS) })
    const player = await api.player(PLAYER)
    expect(player.profile.name).toBe('Jalen Brunson')
    expect([player.averages?.points, player.averages?.fgPct]).toEqual([26.2, 42.7])
    expect(player.games).toHaveLength(19)
    expect(player.games[0]!.opponentScore).toBe(108)
    expect(sorted(calls.espn)).toEqual(sorted(Object.keys(PLAYER_ANSWERS)))
    expect(calls.server).toEqual([])
  })

  it('shows a player without stats or games', async () => {
    const calls = stubFetch({ espn: espnAt({ [ATHLETE]: 'athlete' }) })
    const player = await api.player(PLAYER)
    expect(player.profile.name).toBe('Jalen Brunson')
    expect(player.averages).toBeNull()
    expect(player.games).toEqual([])
    expect(calls.server).toEqual([])
  })

  it('does not ask the server for a player ESPN does not know', async () => {
    const calls = stubFetch({ espn: espnAt({}) })
    await expect(api.player(PLAYER)).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls.server).toEqual([])
  })

  it('asks the server for a player when ESPN fails', async () => {
    const calls = stubFetch({ espn: [json({}, 503)] })
    await expect(api.player(PLAYER)).resolves.toEqual(SERVER_DAY)
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(new RegExp(`/api/players/${PLAYER}$`))
  })

  it('gets a team from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt(TEAM_ANSWERS) })
    const team = await api.team('18')
    expect(team.team.abbreviation).toBe('NY')
    expect(team.record.overall).toBe('12-7')
    expect(team.roster).toHaveLength(6)
    const [last, next] = [team.lastGames, team.nextGames]
    expect([last.length, next.length]).toEqual([5, 5])
    expect(last.every((g) => g.status.state === 'post')).toBe(true)
    expect(next.every((g) => g.status.state === 'pre')).toBe(true)
    expect(last[0]!.date! > last.at(-1)!.date!).toBe(true) // newest first
    expect(next[0]!.date! < next.at(-1)!.date!).toBe(true) // soonest first
    expect(last[0]!.away.team.abbreviation).toBe('MIA')
    expect(sorted(calls.espn)).toEqual(sorted(Object.keys(TEAM_ANSWERS)))
    expect(calls.server).toEqual([])
  })

  it('shows a team when the playoff schedule fails', async () => {
    const calls = stubFetch({ espn: espnAt({ ...TEAM_ANSWERS, [`${SITE}/teams/18/schedule?seasontype=3`]: json({}, 500) }) })
    expect((await api.team('18')).lastGames).toHaveLength(5)
    expect(calls.server).toEqual([])
  })

  it('gets a team schedule from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt(TEAM_ANSWERS) })
    const schedule = await api.teamSchedule('18')
    expect(schedule.team.abbreviation).toBe('NY')
    const dates = schedule.games.map((g) => g.date!)
    expect(dates).toHaveLength(14)
    expect(dates).toEqual([...dates].sort())
    expect(calls.server).toEqual([])
  })

  it('does not ask the server for a team ESPN answers without a team', async () => {
    const calls = stubFetch({ espn: espnAt({ [`${SITE}/teams/999/`]: json({}) }) })
    await expect(api.team('999')).rejects.toMatchObject({ kind: 'not_found' })
    await expect(api.teamSchedule('999')).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls.server).toEqual([])
  })

  it('asks the server for a team when ESPN has no team page at all', async () => {
    // A team ESPN doesn't know is a placeholder ("TBD"), never a 404: a 404 means the address is gone.
    const calls = stubFetch({ espn: espnAt({ ...TEAM_ANSWERS, [`${SITE}/teams/18/`]: json({}, 404) }) })
    await expect(api.team('18')).resolves.toEqual(SERVER_DAY)
    expect(calls.server).toHaveLength(1)
  })

  it('refreshes a team past the HTTP cache', async () => {
    stubFetch({ espn: espnAt(TEAM_ANSWERS) })
    await api.team('18', { fresh: true })
    expect(vi.mocked(fetch).mock.calls.map(([, init]) => init?.cache)).toEqual(['no-cache', 'no-cache', 'no-cache', 'no-cache'])
  })

  it('gets the standings from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt({ [`${WEB}/v2/sports/basketball/nba/standings`]: 'standings' }) })
    const standings = await api.standings()
    expect(standings.conferences.map((c) => c.shortName)).toEqual(['East', 'West'])
    expect(standings.conferences[1]!.entries[1]!.gamesBehind).toBe(0.5)
    expect(calls.server).toEqual([])
  })

  it('asks the server when ESPN sends standings it cannot read', async () => {
    const calls = stubFetch({ espn: [json({})] })
    await expect(api.standings()).resolves.toEqual(SERVER_DAY)
    expect(calls.server).toHaveLength(1)
  })

  it('gets the leaders from ESPN, and the server when ESPN sends none', async () => {
    const leaders = 'https://site.api.espn.com/apis/site/v3/sports/basketball/nba/leaders'
    const calls = stubFetch({ espn: espnAt({ [leaders]: 'leaders' }) })
    expect((await api.leaders()).categories[0]!.leaders[0]!.displayValue).toBe('36.3')
    expect(calls.espn).toEqual([leaders])
    expect(calls.server).toEqual([])

    const empty = stubFetch({ espn: [json({})] })
    await expect(api.leaders()).resolves.toEqual(SERVER_DAY)
    expect(empty.server).toHaveLength(1)
  })

  it("searches ESPN with the server's query", async () => {
    const search = `${WEB}/common/v3/search?query=le&limit=12&mode=prefix&type=player&sport=basketball&league=nba`
    const calls = stubFetch({ espn: espnAt({ [search]: 'search_players' }) })
    const results = await api.search('  LE ')
    expect(results.query).toBe('le')
    expect(results.players[0]!.name).toBe('LeBron James')
    expect(calls.espn).toEqual([search])
    expect(calls.server).toEqual([])
  })

  it('leaves queries the server turns away to the server', async () => {
    const calls = stubFetch({ espn: espnAt({}) })
    await api.search('x'.repeat(51))
    expect(calls.espn).toEqual([])
    expect(calls.server).toHaveLength(1)
  })
})

describe('the team list, careers, past seasons and the matchup', () => {
  const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
  const WEB = 'https://site.web.api.espn.com/apis'
  const CORE = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'
  const TEAMS = `${SITE}/teams?cors=1` // an address only the app asks for: see espn/index.ts
  const ATHLETE = `${WEB}/common/v3/sports/basketball/nba/athletes/3934672`
  const CAREER = { [`${ATHLETE}/stats?seasontype=2`]: 'athlete_stats', [`${ATHLETE}/stats?seasontype=3`]: 'athlete_stats_playoffs' }
  const BYATHLETE = `${WEB}/common/v3/sports/basketball/nba/statistics/byathlete?limit=1000&seasontype=2`
  const BYTEAM = `${WEB}/common/v3/sports/basketball/nba/statistics/byteam?limit=50&seasontype=2`
  const SEASON_2026: Record<string, Answer | string> = {
    [`${BYATHLETE}&season=2026`]: 'player_stats_2026',
    [`${CORE}/seasons/2026/types/2/teams/18/record`]: 'team_record_2026',
    [TEAMS]: 'teams',
  }
  const MATCHUP: Record<string, Answer | string> = {
    [BYTEAM]: 'team_stats',
    [BYATHLETE]: 'player_stats',
    [TEAMS]: 'teams',
    [`${WEB}/v2/sports/basketball/nba/standings`]: 'standings',
    [`${SITE}/teams/18/`]: 'team',
    [`${SITE}/teams/18/roster`]: 'team_roster',
  }

  it('gets the teams from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt({ [TEAMS]: 'teams' }) })
    expect((await api.teams()).teams).toHaveLength(30)
    expect(calls.espn).toEqual([TEAMS])
    expect(calls.server).toEqual([])
  })

  it("asks the server for the teams when ESPN's list cannot be read", async () => {
    // A missing CORS header is, to the app, a request that failed.
    const calls = stubFetch({ espn: [new TypeError('Failed to fetch')] })
    await api.teams()
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/teams$/)
  })

  it('asks the server for the teams when ESPN sends none', async () => {
    const calls = stubFetch({ espn: espnAt({ [TEAMS]: json({}) }) })
    await api.teams()
    expect(calls.server).toHaveLength(1)
  })

  it('gets a career from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt(CAREER) })
    const { regular, playoffs } = await api.playerSeasons('3934672')
    expect(regular.seasons[0]!.label).toBe('2026-27')
    expect(regular.seasons[0]!.fgPct).toBeCloseTo(42.7)
    expect(regular.career!.games).toBe(580)
    expect(playoffs.seasons.length).toBeGreaterThan(0)
    expect(calls.server).toEqual([])
  })

  it('shows an empty career for a player without stats', async () => {
    const calls = stubFetch({ espn: espnAt({}) })
    const empty = { seasons: [], career: null }
    await expect(api.playerSeasons('1')).resolves.toEqual({ regular: empty, playoffs: empty })
    expect(calls.server).toEqual([])
  })

  it('shows the regular season when the playoffs fail', async () => {
    const calls = stubFetch({ espn: espnAt({ ...CAREER, [`${ATHLETE}/stats?seasontype=3`]: json({}, 500) }) })
    const { regular, playoffs } = await api.playerSeasons('3934672')
    expect(regular.seasons.length).toBeGreaterThan(0)
    expect(playoffs).toEqual({ seasons: [], career: null })
    expect(calls.server).toEqual([])
  })

  it('gets a past season from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt(SEASON_2026) })
    const season = await api.teamSeason('18', 2026)
    expect(season.label).toBe('2025-26')
    expect(season.record).toBe('53-29')
    expect(season.team.abbreviation).toBe('NY')
    const names = season.players.map((p) => p.name)
    expect(names).toContain('Jalen Brunson')
    expect(names).toContain('Karl-Anthony Towns')
    expect(season.players.every((p) => p.games > 0)).toBe(true)
    const weights = season.players.map((p) => p.games * p.minutes)
    expect(weights).toEqual([...weights].sort((a, b) => b - a))
    expect(calls.espn).toContain(`${BYATHLETE}&season=2026`)
    expect(calls.server).toEqual([])
  })

  /** The 2026 season with Brunson traded in from team 17. */
  function tradedBrunson(): Response {
    const raw = structuredClone(espnFixture('player_stats_2026')) as { athletes: { athlete: Record<string, unknown> }[] }
    raw.athletes.find((a) => a.athlete.displayName === 'Jalen Brunson')!.athlete.teams = [{ id: '17' }, { id: '18' }]
    return json(raw)
  }

  it('lists a traded player with his numbers for this team', async () => {
    const calls = stubFetch({ espn: espnAt({ ...SEASON_2026, ...CAREER, [`${BYATHLETE}&season=2026`]: tradedBrunson() }) })
    const brunson = (await api.teamSeason('18', 2026)).players.find((p) => p.name === 'Jalen Brunson')!
    expect([brunson.games, brunson.points]).toEqual([74, 26]) // his 2025-26 NY row, not the combined 26.04
    expect(calls.server).toEqual([])
  })

  it("keeps a traded player's combined line when his career fails", async () => {
    const answers = { ...SEASON_2026, [`${BYATHLETE}&season=2026`]: tradedBrunson(), [`${ATHLETE}/stats?seasontype=2`]: json({}, 500) }
    const calls = stubFetch({ espn: espnAt(answers) })
    const brunson = (await api.teamSeason('18', 2026)).players.find((p) => p.name === 'Jalen Brunson')!
    expect(brunson.points).toBeCloseTo(26.04, 2)
    expect(calls.server).toEqual([])
  })

  it('does not ask the server for a season that has not started', async () => {
    const calls = stubFetch({ espn: espnAt(SEASON_2026) })
    await expect(api.teamSeason('18', 2099)).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls).toEqual({ espn: [], server: [] })
  })

  it('leaves a year the server refuses to the server', async () => {
    const calls = stubFetch({ espn: espnAt(SEASON_2026) })
    await api.teamSeason('18', 1990)
    expect(calls.espn).toEqual([])
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/teams\/18\/seasons\/1990$/)
  })

  it('gets a matchup from ESPN', async () => {
    const calls = stubFetch({ espn: espnAt(MATCHUP) })
    const matchup = await api.matchup('14', '18')
    expect(matchup.away.team.abbreviation).toBe('MIA')
    expect(matchup.home.record).toBe('12-7')
    expect(matchup.home.players[0]!.name).toBe('Jalen Brunson')
    expect(matchup.home.players.some((p) => p.injury)).toBe(true) // today's injuries, from the roster
    expect(matchup.league.points).toBeGreaterThan(100)
    expect(matchup.homeCourt).toBe(2.5)
    expect(calls.server).toEqual([])
  })

  it('simulates without injuries when a roster fails', async () => {
    // Team 14 has no recording (404), and team 18's roster fails.
    const calls = stubFetch({ espn: espnAt({ ...MATCHUP, [`${SITE}/teams/18/roster`]: json({}, 500) }) })
    const matchup = await api.matchup('14', '18')
    expect([...matchup.away.players, ...matchup.home.players].some((p) => p.injury)).toBe(false)
    expect(calls.server).toEqual([])
  })

  it('does not ask the server for a team ESPN does not know', async () => {
    const calls = stubFetch({ espn: espnAt(MATCHUP) })
    await expect(api.matchup('99', '18')).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls.server).toEqual([])
  })

  it('leaves the same team twice to the server', async () => {
    const calls = stubFetch({ espn: espnAt(MATCHUP) })
    await api.matchup('18', '18')
    expect(calls.espn).toEqual([])
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/sim\/matchup\?away=18&home=18$/)
  })
})

describe('ratings', () => {
  const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
  const summary = (id: string) => `${SITE}/summary?event=${id}`
  const FINAL_DAY = { [`${SITE}/scoreboard?dates=20261127`]: 'scoreboard_final', [summary('401909326')]: 'summary_final' }
  // Its game 401909326 is live (summary_live's own game is on no recorded scoreboard).
  const LIVE_DAY = { [`${SITE}/scoreboard?dates=20261128`]: 'scoreboard_live', [summary('401909326')]: 'summary_live' }

  /** A fresh copy of the api: the ratings it keeps last as long as the app does. */
  async function freshApi() {
    vi.resetModules()
    return (await import('.')).api
  }
  const at = (seconds: number) => vi.setSystemTime(new Date(Date.UTC(2026, 11, 14, 20) + seconds * 1000))
  const asked = (calls: { espn: string[] }, url: string) => calls.espn.filter((u) => u === url).length

  afterEach(() => vi.useRealTimers())

  it("rates a day's games from ESPN", async () => {
    const calls = stubFetch({ espn: espnAt(FINAL_DAY) })
    const day = await (await freshApi()).ratings('20261127')
    expect(day.date).toBe('20261127')
    expect(day.games.map((r) => [r.gameId, r.label])).toEqual([['401909326', 'Instant classic']])
    expect(calls.server).toEqual([])
  })

  it("recaps a day's finished games from the summaries the ratings already downloaded", async () => {
    const calls = stubFetch({ espn: espnAt(FINAL_DAY) })
    const fresh = await freshApi()
    await fresh.ratings('20261127')
    const { games } = await fresh.recap('20261127')
    expect(games.map((g) => [g.gameId, g.best[0]?.name, g.homeChance])).toEqual([['401909326', 'Bam Adebayo', 0.653]])
    expect(asked(calls, summary('401909326'))).toBe(1)
  })

  it('leaves live games out of the recap, and says so when no finished one could be read', async () => {
    stubFetch({ espn: espnAt(LIVE_DAY) })
    await expect((await freshApi()).recap('20261128')).resolves.toEqual({ date: '20261128', games: [] })
    stubFetch({ espn: espnAt({ [`${SITE}/scoreboard?dates=20261127`]: 'scoreboard_final' }) })
    await expect((await freshApi()).recap('20261127')).rejects.toMatchObject({ kind: 'server' })
  })

  it('does not download a finished game again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const calls = stubFetch({ espn: espnAt(FINAL_DAY) })
    const fresh = await freshApi()
    at(0)
    await fresh.ratings('20261127')
    at(600)
    const day = await fresh.ratings('20261127')
    expect(day.games).toHaveLength(1)
    expect(asked(calls, summary('401909326'))).toBe(1)
  })

  it('downloads a live game again after two minutes, not before', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const calls = stubFetch({ espn: espnAt(LIVE_DAY) })
    const fresh = await freshApi()
    at(0)
    await fresh.ratings('20261128')
    at(90)
    expect((await fresh.ratings('20261128')).games).toHaveLength(1)
    expect(asked(calls, summary('401909326'))).toBe(1)
    at(130)
    await fresh.ratings('20261128')
    expect(asked(calls, summary('401909326'))).toBe(2)
  })

  it('rates a game as soon as the scoreboard says it is over, without waiting two minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    let over = false
    const DAY = `${SITE}/scoreboard?dates=20261128`
    const finalBoard = espnFixture('scoreboard_live')
    for (const event of finalBoard.events) {
      if (event.id === '401909326') event.status = event.competitions[0].status = espnFixture('scoreboard_final').events.find((e: { id: string }) => e.id === event.id).status
    }
    const calls = stubFetch({
      espn: (url) => {
        if (over && url === DAY) return json(finalBoard)
        return espnAt(over ? { ...LIVE_DAY, [summary('401909326')]: 'summary_final' } : LIVE_DAY)(url)
      },
    })
    const fresh = await freshApi()
    at(0)
    await fresh.ratings('20261128')
    over = true
    at(30)
    const day = await fresh.ratings('20261128')
    expect(day.games.find((r) => r.gameId === '401909326')?.label).toBe('Instant classic')
    expect(asked(calls, summary('401909326'))).toBe(2)
  })

  it("keeps a live game's last rating when its summary then fails, as the server's cache does", async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    let live = true
    const calls = stubFetch({ espn: (url) => (url === summary('401909326') && !live ? json({}, 500) : espnAt(LIVE_DAY)(url)) })
    const fresh = await freshApi()
    at(0)
    await fresh.ratings('20261128')
    live = false
    at(130)
    expect((await fresh.ratings('20261128')).games).toHaveLength(1)
    expect(asked(calls, summary('401909326'))).toBe(2)
  })

  it('reads the scoreboard Scores just loaded instead of downloading it again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const calls = stubFetch({ espn: espnAt(FINAL_DAY) })
    const fresh = await freshApi()
    at(0)
    await fresh.scoreboard('20261127')
    at(5)
    expect((await fresh.ratings('20261127')).games).toHaveLength(1)
    expect(asked(calls, `${SITE}/scoreboard?dates=20261127`)).toBe(1)
  })

  it('waits for the scoreboard Scores is still downloading (saved scores ask for ratings at once)', async () => {
    const calls = stubFetch({ espn: espnAt(FINAL_DAY) })
    const fresh = await freshApi()
    const [, day] = await Promise.all([fresh.scoreboard('20261127'), fresh.ratings('20261127')])
    expect(day.games).toHaveLength(1)
    expect(asked(calls, `${SITE}/scoreboard?dates=20261127`)).toBe(1)
  })

  it("downloads the scoreboard itself when the one Scores waits for fails", async () => {
    const board = `${SITE}/scoreboard?dates=20261127`
    let failures = 2 // the request and its one retry
    const calls = stubFetch({
      espn: (url) => (url === board && failures-- > 0 ? json({}, 503) : espnAt(FINAL_DAY)(url)),
      server: [json({ date: '20261127', games: [] })],
    })
    const fresh = await freshApi()
    const [, day] = await Promise.all([fresh.scoreboard('20261127'), fresh.ratings('20261127')])
    expect(day.games).toHaveLength(1)
    expect(asked(calls, board)).toBe(3)
    expect(calls.server.filter((u) => u.includes('/ratings'))).toEqual([])
  })

  it('downloads the scoreboard again once it is 10 seconds old', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const calls = stubFetch({ espn: espnAt(FINAL_DAY) })
    const fresh = await freshApi()
    at(0)
    await fresh.scoreboard('20261127')
    at(10)
    await fresh.ratings('20261127')
    expect(asked(calls, `${SITE}/scoreboard?dates=20261127`)).toBe(2)
  })

  it('leaves out a game whose summary fails', async () => {
    const calls = stubFetch({ espn: espnAt({ ...FINAL_DAY, [summary('401909327')]: json({}, 500) }) })
    const day = await (await freshApi()).ratings('20261127')
    expect(day.games.map((r) => r.gameId)).toEqual(['401909326'])
    expect(calls.server).toEqual([])
  })

  it('asks the server for ratings when the scoreboard fails', async () => {
    const calls = stubFetch({ espn: [json({}, 503)] })
    await (await freshApi()).ratings('20261127')
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/ratings\?date=20261127$/)
  })
})

describe('the playoff odds and the model check', () => {
  const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
  const STANDINGS = 'https://site.web.api.espn.com/apis/v2/sports/basketball/nba/standings'
  const monthUrl = (month: string) => `${SITE}/scoreboard?dates=${month}&limit=1000`
  const asked = (calls: { espn: string[] }, url: string) => calls.espn.filter((u) => u === url).length

  /** The recorded calendar runs five days: give it a day in each month of the recorded season. */
  function seasonCalendar() {
    const raw = espnFixture('scoreboard_live')
    raw.leagues[0].calendar = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'].map((m) => `${m}-15T07:00Z`)
    return raw
  }

  /** ESPN as the server's stand-in serves it: months from both recorded seasons, standings by season. */
  const seasonsAt =
    (answers: Record<string, Answer> = {}, month: (value: string) => unknown = monthOf) =>
    (url: string): Answer => {
      if (answers[url]) return answers[url]
      const value = /\/scoreboard\?dates=(\d{6})&limit=1000$/.exec(url)?.[1]
      if (value) return json(month(value))
      if (url === `${SITE}/scoreboard`) return json(seasonCalendar())
      return espnAt({
        [STANDINGS]: 'standings',
        [`${STANDINGS}?season=2026`]: 'standings_2026',
        [`${STANDINGS}?season=2025`]: 'standings_2025',
        [`${STANDINGS}?level=3`]: 'standings_divisions',
      })(url)
    }

  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.parse('2026-11-28T17:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('builds the odds from ESPN', async () => {
    const calls = stubFetch({ espn: seasonsAt() })
    await expect(api.seasonSim()).resolves.toEqual(seasonInputGolden.output)
    expect(calls.server).toEqual([])
  })

  it('asks the server for the odds when a month fails', async () => {
    const calls = stubFetch({ espn: seasonsAt({ [monthUrl('202611')]: json({}, 503) }) })
    await api.seasonSim()
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/sim\/season$/)
  })

  it('builds the odds without last season or divisions', async () => {
    const calls = stubFetch({ espn: seasonsAt({ [`${STANDINGS}?season=2026`]: json({}, 500), [`${STANDINGS}?level=3`]: json({}, 500) }) })
    const input = await api.seasonSim()
    expect(input.teams).toHaveLength(30)
    expect(input.teams.every((t) => t.division === null)).toBe(true)
    expect(calls.server).toEqual([])
  })

  it('downloads a finished month once', async () => {
    const calls = stubFetch({ espn: seasonsAt() })
    await api.seasonSim()
    await api.seasonSim()
    expect(asked(calls, monthUrl('202610'))).toBe(1)
    expect(asked(calls, monthUrl('202611'))).toBe(2) // this month, still being played
    expect(asked(calls, monthUrl('202612'))).toBe(1) // a month to come, reused for a day
  })

  it("builds last season's accuracy from ESPN", async () => {
    const calls = stubFetch({ espn: seasonsAt() })
    expect(closeDeep(await api.backtest(), backtestGolden.output)).toBeNull()
    expect(calls.server).toEqual([])
  })

  it('serves the saved accuracy result without asking anyone', async () => {
    const calls = stubFetch({ espn: seasonsAt() })
    const first = await api.backtest()
    const asks = calls.espn.length
    await expect(api.backtest()).resolves.toEqual(first)
    expect(calls.espn).toHaveLength(asks)
    expect(calls.server).toEqual([])
  })

  it('builds a new accuracy result when the season turns over', async () => {
    const calls = stubFetch({ espn: seasonsAt() })
    await api.backtest()
    vi.setSystemTime(Date.parse('2027-07-02T17:00:00Z'))
    const later = await api.backtest()
    expect(later.season).toBe('2026-27')
    for (const month of ['202610', '202611', '202612', '202701', '202702', '202703', '202704', '202705', '202706']) {
      expect(asked(calls, monthUrl(month))).toBe(1)
    }
  })

  it('never builds or keeps the accuracy result from a season with a month missing', async () => {
    const calls = stubFetch({ espn: seasonsAt({}, (month) => (month === '202601' ? { events: [] } : monthOf(month))) })
    await api.backtest()
    expect(calls.server).toHaveLength(1)
    expect(calls.server[0]).toMatch(/\/api\/sim\/backtest$/)
    expect(readSaved('backtest', '2026')).toBeNull()
  })

  it("leaves a season without games to ESPN's not found", async () => {
    const calls = stubFetch({ espn: seasonsAt({}, () => ({ events: [] })) })
    await expect(api.backtest()).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls.server).toEqual([])
  })
})

describe('a news story', () => {
  const at = (id: string) => `https://content.core.api.espn.com/v1/sports/news/${id}`

  it('comes from ESPN by its number, without the full text', async () => {
    const { headlines } = espnStory('8')!
    const calls = stubFetch({ espn: espnAt({ [at('8')]: json({ headlines: [{ ...headlines[0], story: '<p>All of it.</p>' }] }) }) })
    const story = await api.story('8')
    expect(story).toMatchObject({ id: '8', headline: 'How the trade deadline works', summary: 'Summary of story 8.' })
    expect(JSON.stringify(story)).not.toContain('All of it')
    expect(calls).toEqual({ espn: [at('8')], server: [] })
  })

  it("isn't found when ESPN has none, or when it's one the app leaves out", async () => {
    stubFetch({ espn: espnAt({ [at('4')]: json(espnStory('4')) }) }) // betting
    await expect(api.story('4')).rejects.toMatchObject({ kind: 'not_found' })
    await expect(api.story('404')).rejects.toMatchObject({ kind: 'not_found' })
  })
})

describe('guess the player', () => {
  const STATS = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?limit=1000&seasontype=2'
  const LIST = 'https://sports.core.api.espn.com/v3/sports/basketball/nba/athletes?limit=1000&active=true'
  const STANDINGS = 'https://site.web.api.espn.com/apis/v2/sports/basketball/nba/standings'
  const bios = { items: [{ id: '3934672', height: 74, age: 30 }, { id: '4066261', height: 81, age: 29 }, { id: '3136195', height: 84 }, { id: '1', height: 80, age: 20 }] }

  it('puts the season stats, heights and ages and the conferences together, most minutes first', async () => {
    const calls = stubFetch({ espn: espnAt({ [STATS]: 'player_stats', [LIST]: json(bios), [STANDINGS]: 'standings' }) })
    const players = await api.guessPlayers()
    expect(players.map(({ team, headshot, ...rest }) => ({ ...rest, team: team.abbreviation, photo: headshot?.includes(rest.id) }))).toEqual([
      { id: '3934672', name: 'Jalen Brunson', conference: 'East', position: 'G', height: 74, age: 30, team: 'NY', photo: true },
      { id: '4066261', name: 'Bam Adebayo', conference: 'East', position: 'C', height: 81, age: 29, team: 'MIA', photo: true },
    ]) // Towns has no age, and the other one no stats
    expect(calls.server).toEqual([])
  })

  it('fails without players, rather than having no answer', async () => {
    stubFetch({ espn: espnAt({ [STATS]: 'player_stats', [LIST]: json({ items: [] }), [STANDINGS]: 'standings' }) })
    await expect(api.guessPlayers()).rejects.toMatchObject({ kind: 'server' })
  })
})
