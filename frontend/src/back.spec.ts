import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { endSwipe, handleBack, settleSwipe, startSwipe, swipeProgress, takeGoingBack, useBackLayer } from './back'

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
  it('follows the finger, springs back when cancelled, and ends when the page changes', async () => {
    const root = document.documentElement
    startSwipe('right')
    expect(root.classList.contains('back-swiping')).toBe(true)
    expect(root.style.getPropertyValue('--back-dir')).toBe('-1')
    swipeProgress(0.4)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(root.style.getPropertyValue('--back-progress')).toBe('0.4')

    settleSwipe()
    expect(root.classList.contains('back-settling')).toBe(true)
    expect(root.style.getPropertyValue('--back-progress')).toBe('0')
    endSwipe()
    expect(root.classList.contains('back-swiping')).toBe(false)
    swipeProgress(0.9) // no gesture running: ignored
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(root.style.getPropertyValue('--back-progress')).toBe('0')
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
    document.documentElement.classList.add('back-swiping')
    expect(handleBack(fakeRouter('/teams/18'))).toBe(true)
    expect(document.documentElement.classList.contains('back-settling')).toBe(true)
    wrapper.unmount()
  })
})
