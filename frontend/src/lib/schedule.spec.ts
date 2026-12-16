import { describe, expect, it } from 'vitest'
import { makeGame } from '@/test/factories'
import { calendarLinks, monthsOf } from './schedule'

describe('monthsOf', () => {
  it('groups games by league month, in date order', () => {
    const months = monthsOf([
      makeGame({ id: 'a', date: '2026-11-15T23:00:00Z' }),
      makeGame({ id: 'b', date: '2026-11-20T00:30:00Z' }),
      makeGame({ id: 'c', date: '2026-12-03T00:00:00Z' }),
    ])
    expect(months.map((m) => [m.key, m.label, m.games.map((g) => g.id)])).toEqual([
      ['202611', 'November 2026', ['a', 'b']],
      ['202612', 'December 2026', ['c']],
    ])
  })

  it("puts a game that's past midnight UTC but still evening in New York in the earlier month", () => {
    const [month] = monthsOf([makeGame({ date: '2026-12-01T00:30:00Z' })])
    expect(month!.label).toBe('November 2026')
  })

  it('lists games without a date last', () => {
    const months = monthsOf([makeGame({ id: 'tbd', date: null }), makeGame({ id: 'dec', date: '2026-12-03T00:00:00Z' })])
    expect(months.map((m) => [m.key, m.label])).toEqual([
      ['202612', 'December 2026'],
      ['tbd', 'Date to be set'],
    ])
  })
})

describe('calendarLinks', () => {
  it('subscribes in Apple and Google calendars, or downloads the file', () => {
    const feed = 'https://courtside.test/api/teams/18/calendar.ics'
    const links = calendarLinks(feed)
    expect(links.apple).toBe('webcal://courtside.test/api/teams/18/calendar.ics')
    expect(new URL(links.google).searchParams.get('cid')).toBe(links.apple)
    expect(links.file).toBe(feed)
  })
})
