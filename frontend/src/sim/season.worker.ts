import type { SeasonSimInput } from '@/api/types'
import { type SeasonOptions, simulateSeason } from './season'

/** Runs season simulations off the main thread, so the page stays smooth while 10,000 seasons play. */
export interface SeasonJob {
  id: number
  input: SeasonSimInput
  options: SeasonOptions
}

// Typed by hand: the app compiles against the DOM library, not the worker one.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SeasonJob>) => void) | null
  postMessage: (message: unknown) => void
}

scope.onmessage = (event) => {
  const { id, input, options } = event.data
  scope.postMessage({ id, odds: simulateSeason(input, options) })
}
