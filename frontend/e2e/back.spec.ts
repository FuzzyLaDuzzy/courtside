import { expect, FIXTURES, test } from './fixtures'

/** What the Android app does on its back button and back gesture. */
const androidBack = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as Window & { courtsideBack?: () => boolean }).courtsideBack?.() ?? null)

test.describe('Phone layout', () => {
  test('no screen is wider than the phone (that hides the bottom tabs on Android)', async ({ page, isPhone }) => {
    test.skip(!isPhone, 'phones only')
    for (const path of ['/', '/standings', '/teams', '/players', `/team/${FIXTURES.team}`, `/player/${FIXTURES.player}`]) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(scrollWidth, path).toBeLessThanOrEqual(clientWidth)
    }
  })
})

test.describe('Back (Android button and gesture)', () => {
  test('steps back through pages, then Scores, then lets the app close', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await page.goto('/standings') // a full load: no history to go back through
    await page.getByTestId('standings-east').locator(`a[href="/team/${FIXTURES.team}"]`).click()
    await expect(page).toHaveURL(new RegExp(`/team/${FIXTURES.team}$`))

    expect(await androidBack(page)).toBe(true)
    await expect(page).toHaveURL(/\/standings$/)
    expect(await androidBack(page)).toBe(true) // the first screen of a tab: back to Scores
    await expect(page).toHaveURL(/\/$/)
    expect(await androidBack(page)).toBe(false) // nothing left: the app moves to the background
  })

  test('another day on Scores returns to today first', async ({ page }) => {
    await page.goto(`/?d=${FIXTURES.finalDay}`)
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    expect(await androidBack(page)).toBe(true)
    await expect(page).toHaveURL(/\/$/)
  })

  test("opened straight on a page, back goes to its tab's first screen", async ({ page, isPhone }) => {
    await page.goto(`/player/${FIXTURES.player}`)
    await expect(page.getByRole('heading', { name: /Brunson/ })).toBeVisible()
    // The back arrow follows the same rules.
    await page.getByRole('button', { name: 'Back' }).filter({ visible: true }).first().click()
    await expect(page).toHaveURL(/\/players$/)
    if (!isPhone) return
    expect(await androidBack(page)).toBe(true)
    await expect(page).toHaveURL(/\/$/)
  })

  test('switching standings views adds no steps to go back through', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name: 'Standings' }).click()
    await expect(page).toHaveURL(/\/standings$/)
    await page.getByTestId('standings-nav').getByRole('link', { name: 'Playoff odds' }).click()
    await expect(page).toHaveURL(/\/standings\/odds$/)
    await page.getByTestId('standings-nav').getByRole('link', { name: 'Lottery' }).click()
    await expect(page).toHaveURL(/\/standings\/lottery$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/$/)
  })
})

test('letting go of a back swipe never snaps the page back to full size (touch screens)', async ({ page, isPhone }) => {
  test.skip(!isPhone, 'the gesture is a phone one')
  await page.goto('/')
  await expect(page.getByTestId('game-card').first()).toBeVisible()
  await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name: 'Standings' }).click()
  await expect(page.getByTestId('standings-east')).toBeVisible()
  await page.waitForTimeout(500) // the page has finished sliding in

  // What the Android app sends during the gesture, then every frame until the next page is in.
  const frames = await page.evaluate(async () => {
    const app = window as unknown as { courtsideBackStart(edge: string): void; courtsideBackProgress(p: number): void; courtsideBack(): boolean }
    const main = document.getElementById('main')!
    const frame = () => new Promise(requestAnimationFrame)
    app.courtsideBackStart('left')
    for (const progress of [0.3, 0.6, 0.9]) {
      app.courtsideBackProgress(progress)
      await frame()
      await frame()
    }
    const look = () => ({
      title: main.querySelector('h1')?.textContent?.trim() ?? '',
      width: main.getBoundingClientRect().width / document.documentElement.clientWidth,
      seen: Number(getComputedStyle(main).opacity) * Number(main.firstElementChild ? getComputedStyle(main.firstElementChild).opacity : 0),
    })
    const seen = [look()]
    app.courtsideBack()
    for (const until = performance.now() + 900; performance.now() < until; ) {
      await frame()
      seen.push(look())
    }
    return seen
  })

  expect(frames[0]!.width).toBeLessThan(0.93) // the finger is still down: shrunk
  const leaving = frames.filter((f) => f.title === 'Standings' && f.seen > 0.02)
  expect(leaving.length).toBeGreaterThan(3)
  expect(Math.max(...leaving.map((f) => f.width))).toBeLessThan(0.93) // it fades out as it was
  expect(frames.at(-1)).toMatchObject({ width: 1, seen: 1 }) // and the next page is whole
  await expect(page).toHaveURL(/\/$/)
})

