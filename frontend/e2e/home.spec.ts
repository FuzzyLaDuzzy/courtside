import { expect, FIXTURES, test, watchLayoutShift } from './fixtures'

test.describe('Home', () => {
  test('the bars the page scrolls under are frosted, not just see-through', async ({ page }) => {
    await page.goto('/')
    const bars = page.locator('.glass-bar').filter({ visible: true })
    await expect(bars.first()).toBeVisible()
    // The built CSS once kept only Safari's -webkit- blur: Chrome showed the page crisp through the bars.
    for (const bar of await bars.all()) await expect(bar).toHaveCSS('backdrop-filter', /blur/)
  })

  test('the footer stays out of sight while a page is still loading', async ({ page }) => {
    // Hold each page's code back, as a slow phone network does: the app's frame shows first.
    await page.route(/\/assets\/\w+View-[\w-]+\.js$/, async (route) => {
      await new Promise((r) => setTimeout(r, 800))
      await route.continue()
    })
    const shifted = await watchLayoutShift(page)
    await page.goto('/players')
    await expect(page.getByRole('heading', { name: 'Players', level: 1 })).toBeVisible()
    await page.waitForTimeout(500) // let the frame that showed the page report its shifts
    // The footer used to sit in view on the empty page, then jump away when the page arrived.
    expect(await shifted()).toBeLessThan(0.02)
  })

  test("shows today's live games and yesterday's results", async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: "Today's games" })).toBeVisible()
    const cards = page.getByTestId('game-card')
    await expect(cards.first()).toBeVisible()
    await expect(page.getByTestId('game-status').first()).toHaveText(/Q3 5:42|Half/)
    await expect(page.getByRole('heading', { name: 'Yesterday' })).toBeVisible()
    await expect(page.getByText('Final').first()).toBeVisible()
    await expect(page.getByText('Not affiliated with the NBA. Data and images from ESPN.')).toBeVisible()
  })

  test('while the server is slow, shows the games saved on the last visit', async ({ page }) => {
    test.slow()
    await page.goto('/')
    await expect(page.getByTestId('game-card').first()).toBeVisible()

    // Every API request now takes 8 seconds, like a sleeping free-tier server waking up.
    await page.route('**/api/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 8_000))
      await route.continue().catch(() => {}) // the page may be gone by then
    })
    await page.reload()
    await expect(page.getByTestId('game-card').first()).toBeVisible({ timeout: 2_000 })
    await expect(page.getByTestId('slow-banner')).toContainText('showing what was saved', { timeout: 10_000 })
  })

  test('falls back to team initials when logos cannot load', async ({ page }) => {
    await page.goto(`/?d=${FIXTURES.finalDay}`)
    const card = page.getByTestId('game-card').filter({ hasText: 'Knicks' })
    await expect(card.getByText('NY', { exact: true }).first()).toBeVisible()
  })

  test('the date strip moves to the next day', async ({ page }) => {
    await page.goto('/')
    await page.locator('li:has([aria-current="date"]) + li button').click()
    await expect(page).toHaveURL(/\?d=\d{8}/)
    await expect(page.getByText('Tomorrow', { exact: true }).first()).toBeVisible()
  })

  test('a game card opens the game', async ({ page }) => {
    await page.goto(`/?d=${FIXTURES.finalDay}`)
    await page.getByTestId('game-card').filter({ hasText: 'Knicks' }).click()
    await expect(page).toHaveURL(new RegExp(`/game/${FIXTURES.finalGame}$`))
    await expect(page.getByTestId('hero-score')).toHaveText(/108\s*–\s*105/)
  })

  test('navigation: bottom tabs on phones, sidebar on desktop', async ({ page, isPhone }) => {
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true })
    await expect(nav).toHaveCount(1)
    await nav.getByRole('link', { name: 'Standings' }).click()
    await expect(page).toHaveURL(/\/standings$/)
    const box = await nav.boundingBox()
    expect(box).not.toBeNull()
    if (isPhone) expect(box!.y).toBeGreaterThan(500) // pinned to the bottom
    else expect(box!.x).toBeLessThan(300) // left sidebar
  })
})
