/** Shared motion helpers. Every animation in the app respects "reduce motion". */

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

export const easeOutCubic = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3

/** Value of a tween from `from` to `to` at time `t` (0..1), eased. */
export function tween(from: number, to: number, t: number): number {
  return from + (to - from) * easeOutCubic(t)
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void>; skipTransition?: () => void }
}

/**
 * Phones and tablets skip View Transitions: on a phone-speed CPU they made each page change about
 * three times the work of the plain CSS slide (App.vue), and swallowed taps until they finished.
 */
export const touchScreen = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true

/** The View Transitions API, when available, motion is allowed and the screen isn't a touch screen. */
export function viewTransitions(): ViewTransitionDocument['startViewTransition'] | null {
  if (!supportsViewTransitions || prefersReducedMotion()) return null
  const doc = document as ViewTransitionDocument
  return doc.startViewTransition?.bind(doc) ?? null
}

export const supportsViewTransitions = !touchScreen && typeof document !== 'undefined' && 'startViewTransition' in document
