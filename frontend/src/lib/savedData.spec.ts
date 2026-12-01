import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type MemoryStorage, useMemoryStorage } from '@/testing/memoryStorage'
import { pruneSaved, readSaved, writeSaved } from './savedData'

let storage: MemoryStorage
beforeEach(() => (storage = useMemoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('saved data', () => {
  it('reads back what was written, with when it was saved', () => {
    writeSaved('scoreboard', '20261130', { games: [1, 2] }, 5, 1_000)
    expect(readSaved('scoreboard', '20261130')).toEqual({ data: { games: [1, 2] }, savedAt: 1_000 })
    expect(readSaved('scoreboard', '20261129')).toBeNull()
  })

  it('keeps only the most recent keys of each kind', () => {
    for (const day of ['a', 'b', 'c']) writeSaved('scoreboard', day, day, 2)
    writeSaved('standings', 'current', 'table', 1)
    expect(readSaved('scoreboard', 'a')).toBeNull()
    expect(readSaved('scoreboard', 'b')?.data).toBe('b')
    expect(readSaved('scoreboard', 'c')?.data).toBe('c')
    writeSaved('scoreboard', 'b', 'b2', 2) // refreshed: now the newest, so 'c' goes next
    writeSaved('scoreboard', 'd', 'd', 2)
    expect(readSaved('scoreboard', 'c')).toBeNull()
    expect(readSaved('scoreboard', 'b')?.data).toBe('b2')
    expect(readSaved('standings', 'current')?.data).toBe('table')
  })

  it('ignores copies it cannot read, and anything too big to keep', () => {
    writeSaved('game', '1', 'ok', 5)
    const key = storage.keys().find((k) => k.endsWith(':game:1'))!
    storage.setItem(key, '{not json')
    expect(readSaved('game', '1')).toBeNull()
    writeSaved('game', '2', 'x'.repeat(500_000), 5)
    expect(readSaved('game', '2')).toBeNull()
  })

  it('makes room when storage is full by dropping the oldest copies', () => {
    writeSaved('game', 'old', 'old', 5)
    const setItem = storage.setItem.bind(storage)
    let failures = 1
    vi.spyOn(storage, 'setItem').mockImplementation((key: string, value: string) => {
      if (failures-- > 0) throw new DOMException('full', 'QuotaExceededError')
      setItem(key, value)
    })
    writeSaved('game', 'new', 'new', 5)
    expect(readSaved('game', 'new')?.data).toBe('new')
    expect(readSaved('game', 'old')).toBeNull()
  })

  it('clears copies saved by other versions of the app', () => {
    storage.setItem('courtside:saved:oldbuild:game:1', '{}')
    storage.setItem('courtside:theme', 'light')
    writeSaved('game', '2', 'kept', 5)
    pruneSaved()
    expect(storage.getItem('courtside:saved:oldbuild:game:1')).toBeNull()
    expect(storage.getItem('courtside:theme')).toBe('light')
    expect(readSaved('game', '2')?.data).toBe('kept')
  })

  it('works without storage at all', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(() => writeSaved('game', '1', 'x', 5)).not.toThrow()
    expect(readSaved('game', '1')).toBeNull()
  })
})
