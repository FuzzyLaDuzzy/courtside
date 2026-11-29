import { describe, expect, it } from 'vitest'
import { deltaPoints, fmtChance, fmtDelta, fmtRecord, ordinal } from './sim'

describe('simulation formatting', () => {
  it('formats chances', () => {
    expect(fmtChance(0)).toBe('–')
    expect(fmtChance(0.004)).toBe('<1%')
    expect(fmtChance(0.374)).toBe('37%')
    expect(fmtChance(0.996)).toBe('>99%')
    expect(fmtChance(1)).toBe('100%')
    expect(fmtChance(null)).toBe('–')
  })

  it('formats changes', () => {
    expect(deltaPoints(0.5, 0.38)).toBe(12)
    expect(deltaPoints(0.5, 0.502)).toBeNull()
    expect(fmtDelta(12)).toBe('+12')
    expect(fmtDelta(-8)).toBe('−8')
  })

  it('formats projected records and ordinals', () => {
    expect(fmtRecord(51.6, 30.4)).toBe('52-30')
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '101st',
    ])
  })
})

describe('seasons', () => {
  it('knows the current season and labels any season', async () => {
    const { currentSeason, seasonLabel } = await import('./sim')
    expect(currentSeason('20261129')).toBe(2027)
    expect(currentSeason('20270415')).toBe(2027)
    expect(currentSeason('20270701')).toBe(2028)
    expect(seasonLabel(2026)).toBe('2025-26')
    expect(seasonLabel(2000)).toBe('1999-00')
  })
})
