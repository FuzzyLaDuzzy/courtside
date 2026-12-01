import { NAV_ITEMS, type Tab } from '@/components/layout/nav'

/** The first screen of each main tab. */
export const TAB_ROOTS = Object.fromEntries(NAV_ITEMS.map((item) => [item.tab, item.to])) as Record<Tab, string>

export type BackStep =
  /** Go back one page. */
  | { kind: 'history' }
  /** Replace the current page with `to`. */
  | { kind: 'navigate'; to: string }
  /** Nothing left to go back to: leave the app. */
  | { kind: 'exit' }

export interface Here {
  path: string
  /** The page has query parameters (on Scores: a day other than today). */
  hasQuery: boolean
  tab?: Tab
}

/**
 * What "back" does on a page, the way Android apps behave (anything open on top of the
 * page is closed first, elsewhere):
 * - on Scores showing another day, return to today; on Scores itself, leave the app;
 * - on the first screen of another tab, go to Scores;
 * - elsewhere, go back a page, or to its tab's first screen when the app was opened right here.
 */
export function backStep(here: Here, canGoBack: boolean): BackStep {
  if (here.path === '/') return here.hasQuery ? { kind: 'navigate', to: '/' } : { kind: 'exit' }
  const root = here.tab ? TAB_ROOTS[here.tab] : '/'
  if (here.path === root) return { kind: 'navigate', to: '/' }
  if (canGoBack) return { kind: 'history' }
  return { kind: 'navigate', to: root }
}
