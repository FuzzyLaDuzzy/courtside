import type { BrowserContext, Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

/** Wait for the service worker to take over the page. */
const underServiceWorker = (page: Page) =>
  page.waitForFunction(() => navigator.serviceWorker.ready.then(() => navigator.serviceWorker.controller !== null))

/** No connection at all: the ESPN stand-in is answered by the test itself, so it has to be cut off too. */
async function goOffline(context: BrowserContext) {
  await context.route(/^https:\/\/(site|site\.web|sports\.core)\.api\.espn\.com\//, (route) => route.abort())
  await context.setOffline(true)
}

/** Wait for the screen's data to be saved on the device (done when the browser is idle). */
const saved = (page: Page, kind: string) =>
  page.waitForFunction((name) => Object.keys(localStorage).some((key) => key.startsWith('courtside:saved:') && key.includes(`:${name}:`)), kind)

test.describe('Installable PWA', () => {
  test.use({ serviceWorkers: 'allow' })

  test('has a valid web app manifest', async ({ page, request }) => {
    await page.goto('/')
    const href = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(href).toBeTruthy()
    const manifest = await (await request.get(href!)).json()
    expect(manifest).toMatchObject({ name: 'Courtside', display: 'standalone', start_url: '/' })
    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(true)
  })

  test('pages already visited keep working offline', async ({ page, context }) => {
    await page.goto('/')
    // Wait for the service worker, then load again so data goes through it.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await page.goto('/standings')
    await expect(page.getByTestId('standings-east')).toBeVisible()

    await context.setOffline(true)

    await page.goto('/')
    await expect(page.getByTestId('offline-banner')).toBeVisible()
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await page.goto('/standings')
    await expect(page.getByTestId('standings-east').locator('tbody tr')).toHaveCount(15)

    await context.setOffline(false)
  })

  test('offline, an old answer from the server never replaces newer data', async ({ page, context }) => {
    await page.goto('/standings')
    const first = page.getByTestId('standings-east').locator('tbody tr').first()
    await expect(first).toBeVisible()
    await underServiceWorker(page)
    await saved(page, 'standings')
    const newer = await first.innerText()

    // What an earlier version of the app left behind: the server's standings from days ago.
    await page.evaluate(async () => {
      const old = await (await fetch('/api/standings')).json()
      for (const conference of old.conferences) for (const entry of conference.entries) entry.wins = 1
      await (await caches.open('courtside-api')).put('/api/standings', new Response(JSON.stringify(old)))
    })

    await goOffline(context)
    const asked = (request: { url: () => string }) => request.url().endsWith('/api/standings')
    const answered = Promise.race([page.waitForEvent('requestfinished', asked), page.waitForEvent('requestfailed', asked)])
    await page.goto('/standings')
    await answered
    await page.waitForTimeout(500) // time for an old answer to reach the screen, if there is one
    expect(await first.innerText()).toBe(newer)
  })

  test('seasons, odds and matchups already opened work offline', async ({ page, context }) => {
    const screens = [
      { url: '/standings/odds', there: () => page.getByTestId('odds-east').getByTestId('odds-row').first() },
      { url: '/matchup?away=14&home=18', there: () => page.getByTestId('sim-scoreboard') },
      { url: `/player/${FIXTURES.player}`, there: () => page.getByTestId('career-row').first() },
      { url: `/team/${FIXTURES.team}?season=2026`, there: () => page.getByTestId('season-note').getByText('53-29') },
    ]
    for (const screen of screens) {
      await page.goto(screen.url)
      await expect(screen.there(), screen.url).toBeVisible({ timeout: 30_000 })
      await page.waitForLoadState('networkidle')
    }
    await underServiceWorker(page)
    await page.waitForTimeout(2_500) // copies are saved when the browser is idle, within 2 s

    await goOffline(context)
    for (const screen of screens) {
      await page.goto(screen.url)
      await expect.soft(screen.there(), `${screen.url} offline`).toBeVisible({ timeout: 15_000 })
    }
  })
})
