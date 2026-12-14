import { afterEach, describe, expect, it, vi } from 'vitest'
import { espnFixture } from '@/test/espn'
import calendarGolden from '@/espn/golden/calendar.json'
import gameGolden from '@/espn/golden/game_final.json'
import finalGolden from '@/espn/golden/scoreboard_final.json'
import { api } from '.'

const SERVER_DAY = { date: '20261127', games: [{ id: 'from-server' }] }

type Answer = Response | Error
const ESPN_HOST = /^https:\/\/(site|site\.web)\.api\.espn\.com\//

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
