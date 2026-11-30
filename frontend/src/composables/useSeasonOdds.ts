import { computed, onBeforeUnmount, type Ref, ref, shallowRef, watch } from 'vue'
import type { SeasonSimInput } from '@/api/types'
import { createSeasonRunner } from '@/sim/runner'
import type { Overrides, SeasonOdds, SeasonOptions } from '@/sim/season'

export const SEASON_SIMS = 10_000
// One fixed seed: the same data gives the same odds on every visit, and a "what if"
// is compared against the baseline on the same random numbers, so only your picks move it.
const SEED = 20_270_412

/**
 * Playoff odds for the current data (the baseline) and for your "what if" picks, simulated
 * in a Web Worker (see sim/runner.ts).
 */
export function useSeasonOdds(input: Ref<SeasonSimInput | null>, overrides: Ref<Overrides>) {
  const baseline = shallowRef<SeasonOdds | null>(null)
  const scenario = shallowRef<SeasonOdds | null>(null)
  const busy = ref(false)

  const runner = createSeasonRunner()
  const simulate = (data: SeasonSimInput, options: SeasonOptions) => runner.simulate(data, options)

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
    runner.dispose()
  })

  return {
    baseline,
    scenario,
    /** What to show: your scenario if you've picked any results, else the baseline. */
    odds: computed(() => scenario.value ?? baseline.value),
    busy,
  }
}
