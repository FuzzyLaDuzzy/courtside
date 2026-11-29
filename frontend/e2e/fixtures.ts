import { test as base, expect } from '@playwright/test'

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

/** Game ids and people present in backend/tests/fixtures. */
export const FIXTURES = {
  finalGame: '401909326', // MIA 108 @ NY 105
  liveGame: '401910046', // ORL @ WSH, 1st quarter
  player: '3934672', // Jalen Brunson
  team: '18', // New York Knicks
  finalDay: '20261127',
}
