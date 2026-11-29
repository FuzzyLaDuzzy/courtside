import { describe, expect, it } from 'vitest'
import { easeOutCubic, tween } from './motion'

describe('easing', () => {
  it('starts at 0, ends at 1 and front-loads the motion', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5)
  })

  it('clamps out-of-range times', () => {
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(2)).toBe(1)
  })

  it('tweens between two values', () => {
    expect(tween(0, 26.2, 0)).toBe(0)
    expect(tween(0, 26.2, 1)).toBeCloseTo(26.2)
    expect(tween(10, 0, 1)).toBe(0)
  })
})
