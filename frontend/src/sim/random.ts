/** Seeded randomness, so a simulation can be replayed (and tested) exactly. */

export type Rng = () => number

/** Mulberry32: tiny, fast, and plenty random for sports simulations. Returns [0, 1). */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32)
}

/** Standard normal draws (Marsaglia's polar method; the spare value is kept for the next call). */
export function normalSource(rng: Rng): () => number {
  let spare: number | null = null
  return () => {
    if (spare !== null) {
      const value = spare
      spare = null
      return value
    }
    let u: number
    let v: number
    let s: number
    do {
      u = rng() * 2 - 1
      v = rng() * 2 - 1
      s = u * u + v * v
    } while (s >= 1 || s === 0)
    const factor = Math.sqrt((-2 * Math.log(s)) / s)
    spare = v * factor
    return u * factor
  }
}

/** Index picked with probability proportional to its weight (all weights >= 0). */
export function weightedIndex(weights: ArrayLike<number>, rng: Rng, total?: number): number {
  let sum = total ?? 0
  if (total === undefined) for (let i = 0; i < weights.length; i++) sum += weights[i]!
  if (sum <= 0) return Math.floor(rng() * weights.length)
  let target = rng() * sum
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i]!
    if (target < 0) return i
  }
  return weights.length - 1
}
