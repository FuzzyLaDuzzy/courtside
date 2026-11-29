import { computed, onBeforeUnmount, type Ref, ref, shallowRef, toRaw, watch } from 'vue'
import type { SeasonSimInput } from '@/api/types'
import { type Overrides, type SeasonOdds, type SeasonOptions, simulateSeason } from '@/sim/season'
import type { SeasonJob } from '@/sim/season.worker'

export const SEASON_SIMS = 10_000
// One fixed seed: the same data gives the same odds on every visit, and a "what if"
// is compared against the baseline on the same random numbers, so only your picks move it.
const SEED = 20_270_412

/**
 * Playoff odds for the current data (the baseline) and for your "what if" picks, simulated
 * in a Web Worker. Falls back to the main thread where workers aren't available.
 */
export function useSeasonOdds(input: Ref<SeasonSimInput | null>, overrides: Ref<Overrides>) {
  const baseline = shallowRef<SeasonOdds | null>(null)
  const scenario = shallowRef<SeasonOdds | null>(null)
  const busy = ref(false)

  let worker: Worker | null = null
  let nextId = 0
  const waiting = new Map<number, { resolve: (odds: SeasonOdds) => void; data: SeasonSimInput; options: SeasonOptions }>()

  function startWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null
    try {
      const created = new Worker(new URL('../sim/season.worker.ts', import.meta.url), { type: 'module' })
      created.onmessage = (event: MessageEvent<{ id: number; odds: SeasonOdds }>) => {
        waiting.get(event.data.id)?.resolve(event.data.odds)
        waiting.delete(event.data.id)
      }
      created.onerror = () => {
        // Fall back to the main thread from now on, and finish anything the worker dropped.
        worker = null
        created.terminate()
        for (const [id, job] of waiting) {
          waiting.delete(id)
          job.resolve(simulateSeason(job.data, job.options))
        }
      }
      return created
    } catch {
      return null
    }
  }

  function simulate(data: SeasonSimInput, options: SeasonOptions): Promise<SeasonOdds> {
    worker ??= startWorker()
    if (!worker) return Promise.resolve(simulateSeason(data, options))
    const id = ++nextId
    const job: SeasonJob = { id, input: toRaw(data), options }
    return new Promise((resolve) => {
      waiting.set(id, { resolve, data: job.input, options })
      worker!.postMessage(job)
    })
  }

  const baselines = new WeakMap<SeasonSimInput, SeasonOdds>()
  let generation = 0
  async function run() {
    const data = input.value
    if (!data) return
    const mine = ++generation
    const picks = { ...overrides.value }
    busy.value = true
    try {
      let base = baselines.get(data)
      if (!base) {
        base = await simulate(data, { sims: SEASON_SIMS, seed: SEED })
        baselines.set(data, base)
      }
      if (mine !== generation) return
      baseline.value = base
      if (!Object.keys(picks).length) {
        scenario.value = null
        return
      }
      const odds = await simulate(data, { sims: SEASON_SIMS, seed: SEED, overrides: picks })
      if (mine === generation) scenario.value = odds
    } finally {
      if (mine === generation) busy.value = false
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(input, () => void run(), { immediate: true })
  watch(overrides, () => {
    clearTimeout(timer)
    timer = setTimeout(() => void run(), 200)
  })

  onBeforeUnmount(() => {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
  })

  return {
    baseline,
    scenario,
    /** What to show: your scenario if you've picked any results, else the baseline. */
    odds: computed(() => scenario.value ?? baseline.value),
    busy,
  }
}
