/** The server's recorded ESPN responses (backend/tests/fixtures), for testing the app's own ESPN mappers. */
const recorded = import.meta.glob<unknown>('../../../backend/tests/fixtures/*.json', { eager: true, import: 'default' })

/** A fresh copy of a recorded ESPN response, by file name without `.json`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw ESPN JSON, edited freely by tests
export function espnFixture(name: string): any {
  const data = recorded[`../../../backend/tests/fixtures/${name}.json`]
  if (data === undefined) throw new Error(`No ESPN fixture ${name}`)
  return structuredClone(data)
}

/** A month's scoreboard (`YYYYMM`), as the server's stand-in serves it: both seasons' recorded games in that month. */
export function monthOf(month: string): { events: unknown[] } {
  const prefix = `${month.slice(0, 4)}-${month.slice(4, 6)}`
  const events = ['scoreboard_season', 'scoreboard_season_2026'].flatMap((name) => espnFixture(name).events as { date: string }[])
  return { events: events.filter((e) => e.date.startsWith(prefix)) }
}

/**
 * Where two JSON values differ, or null when they match: numbers within `1e-12` of their size,
 * everything else exactly. For results built with C's erf and log, whose last digits differ
 * between platforms (the server's included).
 */
export function closeDeep(actual: unknown, expected: unknown, path = '$'): string | null {
  if (typeof actual === 'number' && typeof expected === 'number') {
    const scale = Math.max(1, Math.abs(actual), Math.abs(expected))
    return Math.abs(actual - expected) <= 1e-12 * scale ? null : `${path}: ${actual} is not ${expected}`
  }
  if (Array.isArray(actual) && Array.isArray(expected)) {
    if (actual.length !== expected.length) return `${path}: ${actual.length} items, not ${expected.length}`
    for (let i = 0; i < actual.length; i++) {
      const found = closeDeep(actual[i], expected[i], `${path}[${i}]`)
      if (found) return found
    }
    return null
  }
  const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
  if (isObject(actual) && isObject(expected)) {
    const keys = Object.keys(actual).sort()
    const wanted = Object.keys(expected).sort()
    if (keys.join() !== wanted.join()) return `${path}: keys ${keys.join()} are not ${wanted.join()}`
    for (const key of keys) {
      const found = closeDeep(actual[key], expected[key], `${path}.${key}`)
      if (found) return found
    }
    return null
  }
  return Object.is(actual, expected) ? null : `${path}: ${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`
}
