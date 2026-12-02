import { onActivated, onDeactivated } from 'vue'

/** Long enough for the page transition to finish, so a refresh doesn't land in the middle of it. */
const AFTER_TRANSITION_MS = 600

/**
 * Run `fn` each time a kept-alive page is shown again (not when it is first built): tab pages stay
 * built between visits (App.vue), so this is where they refresh their data, once they've slid in.
 */
export function useOnReturn(fn: () => unknown): void {
  let first = true
  let timer: ReturnType<typeof setTimeout> | undefined
  onActivated(() => {
    if (first) return void (first = false)
    timer = setTimeout(() => void fn(), AFTER_TRANSITION_MS)
  })
  onDeactivated(() => clearTimeout(timer))
}
