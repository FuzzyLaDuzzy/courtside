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

/** The View Transitions API, when available and motion is allowed. */
export function viewTransitions(): ViewTransitionDocument['startViewTransition'] | null {
  if (typeof document === 'undefined' || prefersReducedMotion()) return null
  const doc = document as ViewTransitionDocument
  return doc.startViewTransition ? doc.startViewTransition.bind(doc) : null
}

export const supportsViewTransitions = typeof document !== 'undefined' && 'startViewTransition' in document
