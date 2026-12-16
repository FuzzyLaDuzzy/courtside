// The cases of backend/tests/test_parse.py: the app's copy must read ESPN exactly as the server does.
import { describe, expect, it } from 'vitest'
import { dicts, dig, pyRound, pySum, splitMadeAttempted, toColor, toDatetime, toFloat, toInt, toStr } from './parse'

describe('dig', () => {
  it('walks objects and arrays', () => {
    const data = { a: [{ b: 1 }, { b: 2 }] }
    expect(dig(data, 'a', 1, 'b')).toBe(2)
    expect(dig(data, 'a', -1, 'b')).toBe(2)
  })

  it.each([[['missing']], [['a', 5, 'b']], [['a', 'b']], [['a', 0, 'b', 'c']]])('returns the default for the bad path %j', (path) => {
    expect(dig({ a: [{ b: 1 }] }, ...(path as (string | number)[])) ?? 'x').toBe('x')
  })

  it('treats null as missing', () => {
    expect(dig({ a: null }, 'a')).toBeUndefined()
  })

  it('never reads inherited properties', () => {
    expect(dig({}, 'constructor')).toBeUndefined()
  })
})

describe('toInt', () => {
  it.each([
    ['105', 105],
    [105.0, 105],
    ['+3', 3],
    ['-7', -7],
    ['43.6%', 44],
    [{ value: 100.0, displayValue: '100' }, 100],
    [{ displayValue: '88' }, 88],
    ['', null],
    ['--', null],
    [null, null],
    [true, null],
    [[], null],
  ])('%j → %j', (value, expected) => {
    expect(toInt(value)).toBe(expected)
  })

  it('rounds halves to even, as Python does', () => {
    expect([42.5, 43.5, '2.5', -2.5, 0.5, 1.5].map((v) => toInt(v))).toEqual([42, 44, 2, -2, 0, 2])
  })
})

it('toFloat handles commas', () => {
  expect(toFloat('19,812')).toBe(19812)
})

it('toStr rejects containers and blanks', () => {
  expect(toStr({ a: 1 })).toBeNull()
  expect(toStr('   ')).toBeNull()
  expect(toStr(18)).toBe('18')
})

it.each([
  ['1d428a', '#1d428a'],
  ['#F58426', '#f58426'],
  ['red', null],
  ['', null],
  [null, null],
  ['12345', null],
])('toColor(%j) → %j', (value, expected) => {
  expect(toColor(value)).toBe(expected)
})

describe('toDatetime', () => {
  it("parses ESPN's minutes-only format and writes it as the server does", () => {
    expect(toDatetime('2026-11-28T22:00Z')).toBe('2026-11-28T22:00:00Z')
    expect(toDatetime('2026-11-28T00:00:00.000+00:00')).toBe('2026-11-28T00:00:00Z')
    expect(toDatetime('not a date')).toBeNull()
    expect(toDatetime(null)).toBeNull()
  })

  it.each([
    ['2026-11-28T00:00:00.120+00:00', '2026-11-28T00:00:00.120000Z'],
    ['2026-11-28T01:00:00-05:00', '2026-11-28T06:00:00Z'],
    ['2026-11-28', '2026-11-28T00:00:00Z'],
    ['2026-11-28T22:00', '2026-11-28T22:00:00Z'],
    ['20261128T2200Z', '2026-11-28T22:00:00Z'],
    ['2026-11-28 22:00Z', '2026-11-28T22:00:00Z'],
    ['2026-02-30T22:00Z', null],
  ])('%s → %s (as the server writes it)', (value, expected) => {
    expect(toDatetime(value)).toBe(expected)
  })
})

it('dicts drops non-object items', () => {
  expect(dicts([{ a: 1 }, null, 'x', { b: 2 }])).toEqual([{ a: 1 }, { b: 2 }])
  expect(dicts('nope')).toEqual([])
})

describe('pyRound', () => {
  it('rounds like Python', () => {
    const cases = [[0.25, 1], [0.35, 1], [2.675, 2], [0.125, 2], [0.375, 2], [7.25, 1], [7.35, 1], [0.0625, 3], [9.95, 1], [-0.25, 1]] as const
    expect(cases.map(([x, d]) => pyRound(x, d))).toEqual([0.2, 0.3, 2.67, 0.12, 0.38, 7.2, 7.3, 0.062, 9.9, -0.2])
  })

  it('keeps a negative zero with digits, as Python\'s float does, but not without them (an int)', () => {
    expect(Object.is(pyRound(-0.001, 2), -0)).toBe(true)
    expect(Object.is(pyRound(-0.004, 2), -0)).toBe(true)
    expect(Object.is(pyRound(-0.4), 0)).toBe(true)
  })
})

it('splits made-attempted pairs', () => {
  expect(splitMadeAttempted('39-90')).toEqual([39, 90])
  expect(splitMadeAttempted('')).toEqual([null, null])
  expect(splitMadeAttempted(null)).toEqual([null, null])
})

it("adds floats as Python's sum() does (compensated, since 3.12)", () => {
  expect(pySum(Array<number>(10).fill(0.1))).toBe(1) // a plain loop gives 0.9999999999999999
  expect(pySum([0.1, 0.2, 0.3])).toBe(0.6)
  expect(pySum([])).toBe(0)
})
