import { toRaw } from 'vue'
import type { SeasonSimInput } from '@/api/types'
import { type SeasonOdds, type SeasonOptions, simulateSeason } from './season'
import type { SeasonJob } from './season.worker'

/**
 * Runs season simulations in a Web Worker (one per runner), so the page stays smooth.
 * Falls back to the main thread where workers aren't available or the worker crashes;
 * a run in progress is never left waiting.
 */
export interface SeasonRunner {
  simulate(data: SeasonSimInput, options: SeasonOptions): Promise<SeasonOdds>
  dispose(): void
}

export function createSeasonRunner(): SeasonRunner {
  let worker: Worker | null = null
  let nextId = 0
  const waiting = new Map<number, { resolve: (odds: SeasonOdds) => void; data: SeasonSimInput; options: SeasonOptions }>()

  function startWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null
    try {
      const created = new Worker(new URL('./season.worker.ts', import.meta.url), { type: 'module' })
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

  return {
    simulate(data, options) {
      worker ??= startWorker()
      if (!worker) return Promise.resolve(simulateSeason(data, options))
      const id = ++nextId
      const job: SeasonJob = { id, input: toRaw(data), options }
      return new Promise((resolve) => {
        waiting.set(id, { resolve, data: job.input, options })
        worker!.postMessage(job)
      })
    },
    dispose() {
      worker?.terminate()
      worker = null
      waiting.clear()
    },
  }
}
