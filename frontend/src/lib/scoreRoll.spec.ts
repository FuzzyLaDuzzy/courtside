import { describe, expect, it } from 'vitest'
import { rollTo } from './scoreRoll'

describe('rollTo (score tick)', () => {
  it('rolls forward, through 0 like an odometer', () => {
    expect(rollTo(4, 7, true)).toBe(7)
    expect(rollTo(9, 1, true)).toBe(11) // 9 -> 0 -> 1, not back down
    expect(rollTo(8, 0, true)).toBe(10)
  })

  it('keeps going forward from a roll that was interrupted', () => {
    expect(rollTo(11, 3, true)).toBe(13)
    expect(rollTo(17, 2, true)).toBe(22)
    expect(rollTo(28, 1, true)).toBe(1) // the strip would run out: start again from its first cycle
  })

  it('rolls back down when a score is corrected', () => {
    expect(rollTo(5, 3, false)).toBe(3)
    expect(rollTo(12, 9, false)).toBe(9)
    expect(rollTo(1, 9, false)).toBe(9) // nothing below 0: shows the digit directly
  })
})
