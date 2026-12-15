import { afterEach, describe, expect, it, vi } from 'vitest'
import { easeOutCubic, tween } from './motion'

describe('page-change animations (View Transitions)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    delete (document as { startViewTransition?: unknown }).startViewTransition
  })

  /** motion.ts as loaded on a screen with this kind of pointer, in a browser that has View Transitions. */
  async function motionOn(pointer: 'fine' | 'coarse') {
    vi.resetModules()
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === `(pointer: ${pointer})` }))
    Object.assign(document, { startViewTransition: () => ({ finished: Promise.resolve() }) })
    return import('./motion')
  }

  it('run on screens with a mouse', async () => {
    const motion = await motionOn('fine')
    expect(motion.supportsViewTransitions).toBe(true)
    expect(motion.viewTransitions()).toBeTypeOf('function')
  })

  it('are left out on touch screens, where they slow every page change', async () => {
    const motion = await motionOn('coarse')
    expect(motion.supportsViewTransitions).toBe(false)
    expect(motion.viewTransitions()).toBeNull()
  })
})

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
