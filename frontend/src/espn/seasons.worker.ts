import { answer, type SeasonsJob } from './seasons'

/** Downloads, reads and replays whole seasons off the main thread (see seasons.ts). */

// Typed by hand: the app compiles against the DOM library, not the worker one.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SeasonsJob>) => void) | null
  postMessage: (message: unknown) => void
}

scope.onmessage = async (event) => scope.postMessage(await answer(event.data))
