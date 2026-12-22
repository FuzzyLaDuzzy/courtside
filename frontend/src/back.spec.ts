import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { endSwipe, handleBack, landSwipe, oldPageGone, settleSwipe, startSwipe, swipeProgress, takeGoingBack, useBackLayer } from './back'

function fakeRouter(path: string, query: Record<string, string> = {}, tab = 'teams') {
  return {
    currentRoute: { value: { path, query, meta: { tab } } },
    back: vi.fn(),
    replace: vi.fn(async () => {}),
  } as unknown as Router & { back: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> }
}

afterEach(() => {
  window.history.replaceState(null, '')
  takeGoingBack()
})

describe('handleBack', () => {
  it('closes what is open on top first, newest first', async () => {
    const first = ref(true)
    const second = ref(true)
    const Layers = defineComponent({
      setup() {
        useBackLayer(first)
        useBackLayer(second)
        return () => h('div')
      },
    })
    const wrapper = mount(Layers)
    const router = fakeRouter('/teams/18')
    expect(handleBack(router)).toBe(true)
    expect([first.value, second.value]).toEqual([true, false])
    expect(handleBack(router)).toBe(true)
    expect(first.value).toBe(false)
    expect(router.back).not.toHaveBeenCalled()
    await nextTick()
    wrapper.unmount()
  })

  it('goes back a page, and marks the navigation as going back', () => {
    window.history.replaceState({ back: '/teams' }, '')
    const router = fakeRouter('/teams/18')
    expect(handleBack(router)).toBe(true)
    expect(router.back).toHaveBeenCalledOnce()
    expect(takeGoingBack()).toBe(true)
    expect(takeGoingBack()).toBe(false)
  })

  it('opened straight on a page: goes to its tab, then Scores, then lets the app close', () => {
    const detail = fakeRouter('/teams/18')
    expect(handleBack(detail)).toBe(true)
    expect(detail.replace).toHaveBeenCalledWith('/teams')
    const tab = fakeRouter('/teams')
    handleBack(tab)
    expect(tab.replace).toHaveBeenCalledWith('/')
    expect(handleBack(fakeRouter('/', {}, 'home'))).toBe(false)
  })

  it('removes a layer when its component goes away', () => {
    const open = ref(true)
    const wrapper = mount(
      defineComponent({
        setup() {
          useBackLayer(open)
          return () => h('div')
        },
      }),
    )
    wrapper.unmount()
    const router = fakeRouter('/', {}, 'home')
    expect(handleBack(router)).toBe(false)
    expect(open.value).toBe(true)
  })
})

describe('back gesture preview', () => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  let main: HTMLElement
  beforeEach(() => {
    main = document.createElement('main')
    main.id = 'main'
    document.body.append(main)
  })
  afterEach(() => {
    endSwipe()
    main.remove()
  })

  it('moves the page itself with the finger, springs back when cancelled, and ends when the page changes', async () => {
    startSwipe('right')
    expect(main.classList.contains('is-swiping')).toBe(true)
    swipeProgress(0.4)
    await frame()
    expect(main.style.transform).toBe('translateX(-8.0px) scale(0.9600)') // away from the right edge
    expect(document.documentElement.getAttribute('style') ?? '').not.toContain('--back') // nothing page-wide

    settleSwipe()
    expect(main.classList.contains('is-settling')).toBe(true)
    expect(main.style.transform).toBe('')
    endSwipe()
    expect(main.classList.contains('is-swiping')).toBe(false)
    swipeProgress(0.9) // no gesture running: ignored
    await frame()
    expect(main.style.transform).toBe('')
  })

  it('stays shrunk while the page fades out on a touch screen, until the next one arrives', async () => {
    startSwipe('left')
    swipeProgress(0.5)
    await frame()
    const shrunk = main.style.transform
    landSwipe({ samePage: false, captured: false })
    expect(main.style.transform).toBe(shrunk) // no snap back to full size
    expect(main.classList.contains('is-leaving')).toBe(true)
    oldPageGone()
    expect(main.className).toBe('')
    expect(main.style.transform).toBe('')
  })

  it('keeps following a swipe started while a tapped page was still fading out', async () => {
    startSwipe('left')
    oldPageGone()
    swipeProgress(0.5)
    await frame()
    expect(main.classList.contains('is-swiping')).toBe(true)
    expect(main.style.transform).not.toBe('')
  })

  it('never leaves the page faded out, even if nobody says the old one has gone', async () => {
    vi.useFakeTimers()
    try {
      startSwipe('left')
      landSwipe({ samePage: false, captured: false })
      vi.advanceTimersByTime(1000)
      expect(main.className).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('ends at once when a page transition has captured the page', () => {
    startSwipe('left')
    landSwipe({ samePage: false, captured: true })
    expect(main.className).toBe('')
  })

  it('springs back when back stays on the page (another day on Scores returns to today)', () => {
    startSwipe('left')
    landSwipe({ samePage: true, captured: false })
    expect(main.classList.contains('is-settling')).toBe(true)
    expect(main.classList.contains('is-leaving')).toBe(false)
  })

  it('does nothing when the page changed without a swipe', () => {
    landSwipe({ samePage: false, captured: false })
    expect(main.className).toBe('')
  })

  it('back that closes a dialog springs the page back instead of leaving it shrunk', () => {
    const open = ref(true)
    const wrapper = mount(
      defineComponent({
        setup() {
          useBackLayer(open)
          return () => h('div')
        },
      }),
    )
    startSwipe('left')
    expect(handleBack(fakeRouter('/teams/18'))).toBe(true)
    expect(main.classList.contains('is-settling')).toBe(true)
    wrapper.unmount()
  })
})
