/**
 * Defensive helpers for reading loosely-typed ESPN JSON: a copy of backend/app/parse.py.
 *
 * Every helper returns null instead of throwing when a field is missing or has an unexpected
 * type, so a shape change upstream degrades a field rather than breaking a screen. Where Python
 * and JavaScript differ (truthiness, rounding, number parsing) these follow Python, so the app
 * reads ESPN exactly as the server does.
 */

export type Dict = Record<string, unknown>

export const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value)

export const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

export const asDict = (value: unknown): Dict => (isDict(value) ? value : {})

/** Only the object items of a list (drops nulls/strings mixed in). */
export const dicts = (value: unknown): Dict[] => asList(value).filter(isDict)

/** Python truthiness: empty objects and lists are false too. */
export function truthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (isDict(value)) return Object.keys(value).length > 0
  return Boolean(value)
}

/** Walk nested objects/arrays. `dig(x, 'a', 0, 'b')` ~ `x.a[0].b`; undefined when any step is missing or null. */
export function dig(obj: unknown, ...path: (string | number)[]): unknown {
  let cur = obj
  for (const key of path) {
    if (typeof key === 'number') {
      if (!Array.isArray(cur) || key < -cur.length || key >= cur.length) return undefined
      cur = cur[key < 0 ? cur.length + key : key]
    } else if (isDict(cur)) {
      cur = Object.hasOwn(cur, key) ? cur[key] : undefined
    } else {
      return undefined
    }
    if (cur === null || cur === undefined) return undefined
  }
  return cur
}

export function toStr(value: unknown): string | null {
  if (value === null || value === undefined || typeof value === 'object') return null
  const text = (typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value)).trim()
  return text || null
}

// What Python's float() accepts, less inf/nan (which the server could not round anyway).
const FLOAT = /^[+-]?(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:e[+-]?\d(?:_?\d)*)?$/i

/** Accepts numbers, numeric strings ("43.5", "43.5%", "19,812") and ESPN value objects. */
export function toFloat(value: unknown): number | null {
  if (isDict(value)) value = Object.hasOwn(value, 'value') ? value.value : value.displayValue
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  let cleaned = value.trim().replace(/%+$/, '').replaceAll(',', '')
  if (cleaned.startsWith('+')) cleaned = cleaned.slice(1)
  return pyFloat(cleaned)
}

/** Python's float(text) for number literals: spaces around, underscores between digits. */
export function pyFloat(text: string): number | null {
  const cleaned = text.trim()
  return FLOAT.test(cleaned) ? Number(cleaned.replaceAll('_', '')) : null
}

/**
 * Python's sum() of floats. Since 3.12 it carries the rounding error of each addition along
 * (Neumaier's method), so sum([0.1] * 10) is exactly 1.0 where a plain loop gives 0.9999999999999999.
 */
export function pySum(values: number[]): number {
  if (!values.length) return 0
  let total = values[0]!
  let carried = 0
  for (const x of values.slice(1)) {
    const t = total + x
    carried += Math.abs(total) >= Math.abs(x) ? total - t + x : x - t + total
    total = t
  }
  return carried && Number.isFinite(carried) ? total + carried : total
}

/**
 * Python's round(x, digits). It rounds the exact binary value, so round(9.95, 1) is 9.9 (that
 * double is a hair below 9.95), and exact ties go to the even neighbour (round(0.125, 2) is 0.12).
 * toFixed also rounds the exact value but breaks ties upward; 25 more digits show a tie as "5"
 * followed by zeros.
 */
export function pyRound(x: number, digits = 0): number {
  if (!Number.isFinite(x) || Math.abs(x) >= 2 ** 52) return x // already whole
  const exact = Math.abs(x).toFixed(digits + 25)
  const kept = exact.slice(0, exact.indexOf('.') + 1 + digits) // "0.12" or "42."
  const tie = /^50*$/.test(exact.slice(kept.length))
  const evenTie = tie && Number(kept.replace('.', '').at(-1)) % 2 === 0
  const rounded = Math.sign(x) * Number(evenTie ? kept : Math.abs(x).toFixed(digits))
  return rounded === 0 && !digits ? 0 : rounded // round(x) is an int, never -0; round(x, 2) is a float and keeps it
}

export function toInt(value: unknown): number | null {
  const number = toFloat(value)
  return number === null ? null : pyRound(number)
}

/**
 * A comparator for Python's `sorted(key=...)` with a tuple key: element by element, numbers by
 * value and text by code unit (Python compares code points; the two agree outside emoji).
 * Equal keys give 0, so the sort keeps their order, as Python's does.
 */
export const byKeys =
  <T>(key: (item: T) => (number | string)[]) =>
  (a: T, b: T): number => {
    const [ka, kb] = [key(a), key(b)]
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! < kb[i]! ? -1 : 1
    return 0
  }

/** `"39-90"` → `[39, 90]`. */
export function splitMadeAttempted(value: unknown): [number | null, number | null] {
  const text = toStr(value)
  const at = text ? text.indexOf('-') : -1
  return at < 0 ? [null, null] : [toInt(text!.slice(0, at)), toInt(text!.slice(at + 1))]
}

export function toBool(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string' && ['true', 'false'].includes(value.toLowerCase())) return value.toLowerCase() === 'true'
  return null
}

// The ISO 8601 forms Python's datetime.fromisoformat reads (basic or extended, any separator),
// less week and ordinal dates, which ESPN never sends.
const ISO =
  /^(\d{4})(-?)(\d{2})\2(\d{2})(?:.(\d{2})(?::?(\d{2})(?::?(\d{2})(?:[.,](\d+))?)?)?(?:(Z)|([+-])(\d{2})(?::?(\d{2})(?::?(\d{2}))?)?)?)?$/

/**
 * Parse ESPN timestamps such as `2026-11-28T22:00Z` into UTC, written as the server's JSON writes
 * them: `2026-11-28T22:00:00Z`, with microseconds only when there are any.
 */
export function toDatetime(value: unknown): string | null {
  const text = toStr(value)
  const m = text ? ISO.exec(text) : null
  if (!m) return null
  const [year, month, day, hour, minute, second, offH, offM, offS] = [1, 3, 4, 5, 6, 7, 11, 12, 13].map((i) => Number(m[i] ?? 0)) as [
    number, number, number, number, number, number, number, number, number,
  ]
  if (hour > 23 || minute > 59 || second > 59 || offH > 23 || offM > 59 || offS > 59) return null

  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day) // not Date.UTC: it reads years below 100 as 19xx
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  const offset = (m[10] === '-' ? -1 : 1) * (offH * 3600 + offM * 60 + offS)
  date.setUTCHours(hour, minute, second - offset)

  const micros = (m[8] ?? '').padEnd(6, '0').slice(0, 6)
  return `${date.toISOString().slice(0, 19)}${micros === '000000' ? '' : `.${micros}`}Z`
}

const HEX = /^#?([0-9a-fA-F]{6})$/

/** Normalise `"1d428a"` / `"#1D428A"` to `"#1d428a"`; anything else → null. */
export function toColor(value: unknown): string | null {
  const match = HEX.exec(toStr(value) ?? '')
  return match ? `#${match[1]!.toLowerCase()}` : null
}
