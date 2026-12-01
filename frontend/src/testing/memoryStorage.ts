import { vi } from 'vitest'

/** An in-memory Web Storage for unit tests (newer Node versions shadow the test DOM's own). */
export class MemoryStorage implements Storage {
  private items = new Map<string, string>()

  get length(): number {
    return this.items.size
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value))
  }

  removeItem(key: string): void {
    this.items.delete(key)
  }

  clear(): void {
    this.items.clear()
  }

  keys(): string[] {
    return [...this.items.keys()]
  }
}

/** Give the test a fresh, empty `localStorage`. */
export function useMemoryStorage(): MemoryStorage {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  return storage
}
