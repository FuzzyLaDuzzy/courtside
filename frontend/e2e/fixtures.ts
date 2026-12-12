import { test as base, expect, type Page } from '@playwright/test'

/**
 * Shared test setup. ESPN's image CDN is blocked so runs never depend on the
 * network: every logo and headshot falls back to team-coloured initials.
 */
export const test = base.extend<{ isPhone: boolean }>({
  isPhone: async ({}, use, testInfo) => {
    await use(testInfo.project.name === 'phone')
  },
  context: async ({ context }, use) => {
    await context.route(/^https:\/\/a\.espncdn\.com\//, (route) => route.abort())
    await use(context)
  },
})

export { expect }

/**
 * Starts adding up how far the page jumps on its own (layout shift with no tap or key before it).
 * Call before page.goto; the returned function reads the total. Under 0.1 is "good", 0 is still.
 */
export async function watchLayoutShift(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { shifted: number }
    w.shifted = 0
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
        if (!e.hadRecentInput) w.shifted += e.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  return () => page.evaluate(() => (window as unknown as { shifted: number }).shifted)
}

/** Game ids and people present in backend/tests/fixtures. */
export const FIXTURES = {
  finalGame: '401909326', // MIA 108 @ NY 105
  liveGame: '401910046', // ORL @ WSH, 1st quarter
  player: '3934672', // Jalen Brunson
  team: '18', // New York Knicks
  finalDay: '20261127',
}
