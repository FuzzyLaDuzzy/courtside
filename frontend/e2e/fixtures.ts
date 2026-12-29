import { test as base, expect, type Page } from '@playwright/test'
import { RECORDED_ESPN } from '../playwright.config'
import { espnNews, espnStory, espnTransactions } from '../src/test/news'

/**
 * Shared test setup. Runs never depend on the network: ESPN's image CDN is blocked, so every
 * logo and headshot falls back to team-coloured initials, and the app's own requests to ESPN
 * are answered from the recorded fixtures (backend/tests/fixtures) by the test server.
 */

// Like ESPN, which lets a browser read everything the app asks it except a team without the trailing
// slash, and the team list as other clients ask for it: ESPN sends its CORS header on the list only
// when the request that filled its cache sent one, and theirs don't. The app asks for the list with
// ?cors=1, an address no one else uses. No header is, to the app, a request that failed (left out
// here: Chromium doesn't hold Playwright's answers to CORS). A team with the slash is the same team.
const browserBlocked = (url: URL) =>
  /\/nba\/teams\/\d+$/.test(url.pathname) || (/\/nba\/teams$/.test(url.pathname) && url.searchParams.get('cors') !== '1')
/** What only the app reads isn't among the server's recorded responses. */
const OWN_SAMPLES: Record<string, (() => unknown) | undefined> = { news: espnNews, transactions: espnTransactions }

export const test = base.extend<{ isPhone: boolean }>({
  isPhone: async ({}, use, testInfo) => {
    await use(testInfo.project.name === 'phone')
  },
  context: async ({ context, baseURL }, use) => {
    await context.route(/^https:\/\/a\.espncdn\.com\//, (route) => route.abort())
    await context.route(/^https:\/\/(site|site\.web|sports\.core|content\.core)\.api\.espn\.com\//, async (route) => {
      try {
        const url = new URL(route.request().url())
        if (browserBlocked(url)) return await route.abort()
        const last = url.pathname.split('/').pop()!
        if (url.host.startsWith('content.')) {
          const story = espnStory(last)
          return await route.fulfill({ status: story ? 200 : 404, json: story ?? {}, headers: { 'access-control-allow-origin': '*' } })
        }
        const own = OWN_SAMPLES[last]
        if (own) return await route.fulfill({ json: own(), headers: { 'access-control-allow-origin': '*' } })
        url.pathname = url.pathname.replace(/\/$/, '')
        const response = await route.fetch({ url: espnStandIn(url.toString(), baseURL) })
        await route.fulfill({
          status: response.status(),
          body: await response.body(),
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
        })
      } catch {
        // The test ended while this was in flight (or the stand-in failed: the app then asks the server).
        await route.abort().catch(() => {})
      }
    })
    await use(context)
  },
})

export { expect }

/** The test server's stand-in for an ESPN API address: it answers from the recorded fixtures. */
export const espnStandIn = (url: string, baseURL: string | undefined) =>
  RECORDED_ESPN
    ? url.replace(/^https:\/\/[^/]+/, RECORDED_ESPN)
    : new URL(`/api/_fixtures/espn?url=${encodeURIComponent(url)}`, baseURL).toString()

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
