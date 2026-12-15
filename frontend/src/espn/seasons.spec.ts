import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SeasonGame } from '@/api/types'
import { readSaved, writeSaved } from '@/lib/savedData'
import { monthOf } from '@/test/espn'
import { answer, createSeasonsRunner, DAY_MS, reusableMonth, seasonGames, type SeasonsJob } from './seasons'
import { mapSeasonGames } from './sim'

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
const monthUrl = (month: string) => `${SITE}/scoreboard?dates=${month}&limit=1000`
const gamesOf = (month: string) => mapSeasonGames(monthOf(month))
const NOW = Date.parse('2026-12-14T17:00:00Z')

/** ESPN answering each month from the recordings, or with `status` for the months listed. */
function stubMonths(failing: Record<string, number> = {}) {
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url)
      const month = /dates=(\d{6})&/.exec(url)?.[1]
      if (!month) return new Response('{}', { status: 404 })
      return new Response(JSON.stringify(failing[month] ? {} : monthOf(month)), { status: failing[month] ?? 200 })
    }),
  )
  return asked
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('reusableMonth', () => {
  it('reuses a finished month for good', () => {
    const october = gamesOf('202610')
    expect(october.every((g) => g.state === 'post')).toBe(true)
    expect(reusableMonth(october, NOW - 365 * DAY_MS, '202610', '202612', NOW)).toBe(true)
  })

  it('downloads this month every time', () => {
    expect(reusableMonth(gamesOf('202612'), NOW - 1000, '202612', '202612', NOW)).toBe(false)
  })

  it('reuses a month to come for a day', () => {
    const february = gamesOf('202702')
    expect(reusableMonth(february, NOW - 23 * 3_600_000, '202702', '202612', NOW)).toBe(true)
    expect(reusableMonth(february, NOW - 25 * 3_600_000, '202702', '202612', NOW)).toBe(false)
  })

  it('keeps downloading a past month with a postponed game', () => {
    const games: SeasonGame[] = gamesOf('202610').map((g, i) => (i ? g : { ...g, state: 'postponed', homeScore: null, awayScore: null }))
    expect(reusableMonth(games, NOW - DAY_MS, '202611', '202612', NOW)).toBe(false)
  })

  it('never reuses an empty month', () => {
    expect(reusableMonth([], NOW - DAY_MS, '202611', '202612', NOW)).toBe(false)
    expect(reusableMonth([], NOW, '202702', '202612', NOW)).toBe(false)
  })
})

describe('seasonGames', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  it('downloads only the months it cannot reuse', async () => {
    writeSaved('season-month', '202610', gamesOf('202610'), 12, NOW - 30 * DAY_MS)
    const asked = stubMonths()
    const games = await seasonGames(['202610', '202611', '202612'], false)
    expect(asked.sort()).toEqual([monthUrl('202611'), monthUrl('202612')])
    expect(games.map((g) => g.id)).toEqual([...gamesOf('202610'), ...gamesOf('202611'), ...gamesOf('202612')].map((g) => g.id))
  })

  it('saves what it downloads', async () => {
    stubMonths()
    await seasonGames(['202611'], false)
    expect(readSaved<SeasonGame[]>('season-month', '202611')?.data).toEqual(gamesOf('202611'))
  })
})

describe('the seasons runner', () => {
  it('runs on the main thread without a worker', async () => {
    stubMonths()
    const months = await createSeasonsRunner().months(['202611'], false)
    expect(months.get('202611')).toEqual(gamesOf('202611'))
  })

  it('finishes a job on the main thread when the worker crashes', async () => {
    stubMonths()
    vi.stubGlobal(
      'Worker',
      class {
        onmessage: ((event: MessageEvent) => void) | null = null
        onerror: ((event: Event) => void) | null = null
        postMessage() {
          setTimeout(() => this.onerror?.(new Event('error')))
        }
        terminate() {}
      },
    )
    const months = await createSeasonsRunner().months(['202611'], false)
    expect(months.get('202611')).toEqual(gamesOf('202611'))
  })

  it('returns a failed job as the same ApiError', async () => {
    stubMonths({ '202611': 404 })
    // A worker that answers as the real one does, through a structured clone.
    vi.stubGlobal(
      'Worker',
      class {
        onmessage: ((event: MessageEvent) => void) | null = null
        onerror: ((event: Event) => void) | null = null
        postMessage(job: SeasonsJob) {
          void answer(job).then((reply) => this.onmessage?.({ data: structuredClone(reply) } as MessageEvent))
        }
        terminate() {}
      },
    )
    await expect(createSeasonsRunner().months(['202611'], false)).rejects.toMatchObject({ name: 'ApiError', kind: 'not_found', status: 404 })
  })
})
