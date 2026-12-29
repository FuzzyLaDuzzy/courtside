import { describe, expect, it } from 'vitest'
import {
  dayDiff,
  dayInZone,
  dayToInput,
  formatDay,
  formatTipoff,
  inputToDay,
  isDay,
  leagueToday,
  relativeDay,
  shiftDay,
  timeAgo,
} from './dates'

describe('leagueToday', () => {
  it.each([
    ['2026-11-29T04:00:00Z', '20261128'], // 11pm ET
    ['2026-11-29T10:30:00Z', '20261128'], // 5:30am ET: still last night's slate
    ['2026-11-29T11:30:00Z', '20261129'], // 6:30am ET
    ['2026-07-04T09:59:00Z', '20260703'], // 5:59am EDT
  ])('%s -> %s', (iso, expected) => {
    expect(leagueToday(new Date(iso))).toBe(expected)
  })
})

it.each([
  ['2026-12-29T18:00:20Z', '1 min ago'],
  ['2026-12-29T17:02:00Z', '59 min ago'],
  ['2026-12-29T13:10:00Z', '5 h ago'],
  ['2026-12-27T17:00:00Z', '2 days ago'],
  ['2026-12-29T18:05:00Z', '1 min ago'], // this device's clock is behind
])('timeAgo %s -> %s', (then, expected) => {
  expect(timeAgo(Date.parse(then), Date.parse('2026-12-29T18:00:30Z'))).toBe(expected)
})

describe('day arithmetic', () => {
  it('shifts across month and year boundaries', () => {
    expect(shiftDay('20261130', 1)).toBe('20261201')
    expect(shiftDay('20270101', -1)).toBe('20261231')
    expect(shiftDay('20280228', 1)).toBe('20280229')
  })

  it('computes signed day differences', () => {
    expect(dayDiff('20261128', '20261201')).toBe(3)
    expect(dayDiff('20261128', '20261127')).toBe(-1)
  })

  it('labels relative days', () => {
    expect(relativeDay('20261128', '20261128')).toBe('Today')
    expect(relativeDay('20261127', '20261128')).toBe('Yesterday')
    expect(relativeDay('20261129', '20261128')).toBe('Tomorrow')
    expect(relativeDay('20261125', '20261128')).toBeNull()
  })

  it('validates real calendar days only', () => {
    expect(isDay('20261128')).toBe(true)
    expect(isDay('20260230')).toBe(false)
    expect(isDay('2026-11-28')).toBe(false)
    expect(isDay(20261128)).toBe(false)
  })

  it('round-trips date input values', () => {
    expect(dayToInput('20261128')).toBe('2026-11-28')
    expect(inputToDay('2026-11-28')).toBe('20261128')
    expect(inputToDay('')).toBeNull()
  })

  it('formats a day without shifting it by the local time zone', () => {
    expect(formatDay('20261128', { weekday: 'long', month: 'short', day: 'numeric' }, 'en-US')).toBe(
      'Saturday, Nov 28',
    )
  })

  it('reads the calendar day in a zone', () => {
    const instant = new Date('2026-11-29T01:00:00Z')
    expect(dayInZone(instant, 'America/Los_Angeles')).toBe('20261128')
    expect(dayInZone(instant, 'Europe/Lisbon')).toBe('20261129')
  })
})

describe('formatTipoff', () => {
  const tip = '2026-11-29T01:00:00Z' // 8pm ET on the 11/28 league day

  it('shows plain local time when it is the same calendar day', () => {
    expect(formatTipoff(tip, '20261128', { timeZone: 'America/Los_Angeles', locale: 'en-US' })).toBe('5:00 PM')
  })

  it('adds the weekday when local time is already the next day', () => {
    expect(formatTipoff(tip, '20261128', { timeZone: 'Europe/Lisbon', locale: 'en-US' })).toBe('Sun 1:00 AM')
  })

  it('handles bad input', () => {
    expect(formatTipoff('nope', '20261128')).toBe('TBD')
  })
})

describe('dateFormatter', () => {
  it('reuses one formatter per locale and options', async () => {
    const { dateFormatter } = await import('./dates')
    const a = dateFormatter('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    expect(dateFormatter('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })).toBe(a)
    expect(dateFormatter('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' })).not.toBe(a)
    expect(a.format(new Date(Date.UTC(2026, 10, 29)))).toBe('Nov 29')
  })
})
