import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { searchKey, usePlayerSearch } from './usePlayerSearch'

/** ESPN's answer to a player search (the app asks ESPN itself, the server only if that fails). */
function response(names: string[]) {
  const items = names.map((name, i) => ({ id: String(i), type: 'player', displayName: name }))
  return new Response(JSON.stringify({ items }), { status: 200 })
}

function setup(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock)
  const query = ref('')
  let state!: ReturnType<typeof usePlayerSearch>
  mount(
    defineComponent({
      setup() {
        state = usePlayerSearch(query, { delay: 100 })
        return () => h('div')
      },
    }),
  )
  return { query, state: () => state }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('searchKey', () => {
  it('matches the API normalisation', () => {
    expect(searchKey('  LeBron   James ')).toBe('lebron james')
  })
})

describe('usePlayerSearch', () => {
  it('waits for typing to pause, then searches once', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(['LeBron James']))
    const { query, state } = setup(fetchMock)
    query.value = 'le'
    await nextTick()
    query.value = 'leb'
    await nextTick()
    expect(state().status.value).toBe('loading')
    await vi.advanceTimersByTimeAsync(100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0]![0])).toContain('query=leb')
    expect(state().players.value.map((p) => p.name)).toEqual(['LeBron James'])
    expect(state().resultsFor.value).toBe('leb')
  })

  it('does not search for a single letter', async () => {
    const fetchMock = vi.fn()
    const { query, state } = setup(fetchMock)
    query.value = 'l'
    await nextTick()
    await vi.advanceTimersByTimeAsync(500)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(state().status.value).toBe('idle')
  })

  it('answers repeated queries from memory', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => response(['Stephen Curry']))
    const { query, state } = setup(fetchMock)
    query.value = 'cu'
    await nextTick()
    await vi.advanceTimersByTimeAsync(100)
    query.value = 'cur'
    await nextTick()
    await vi.advanceTimersByTimeAsync(100)
    query.value = 'cu'
    await nextTick()
    expect(state().status.value).toBe('ready')
    expect(state().resultsFor.value).toBe('cu')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports errors', async () => {
    const { query, state } = setup(vi.fn().mockResolvedValue(new Response('{}', { status: 502 })))
    query.value = 'zz'
    await nextTick()
    await vi.advanceTimersByTimeAsync(1_000) // ESPN, its one retry 400 ms later, then the server
    expect(state().status.value).toBe('error')
  })
})
