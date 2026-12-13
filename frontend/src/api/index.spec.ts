import { afterEach, describe, expect, it, vi } from 'vitest'
import { espnFixture } from '@/test/espn'
import calendarGolden from '@/espn/golden/calendar.json'
import gameGolden from '@/espn/golden/game_final.json'
import finalGolden from '@/espn/golden/scoreboard_final.json'
import { api } from '.'

const SERVER_DAY = { date: '20261127', games: [{ id: 'from-server' }] }

type Answer = Response | Error
/** Stub fetch: ESPN and the server each answer in turn from their own list (the last answer repeats). */
function stubFetch({ espn, server = [new Response(JSON.stringify(SERVER_DAY))] }: { espn: Answer[]; server?: Answer[] }) {
  const calls = { espn: [] as string[], server: [] as string[] }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const [who, answers] = url.startsWith('https://site.api.espn.com/') ? (['espn', espn] as const) : (['server', server] as const)
      const answer = answers[Math.min(calls[who].length, answers.length - 1)]!
      calls[who].push(url)
      if (answer instanceof Error) throw answer
      return answer.clone()
    }),
  )
  return calls
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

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
