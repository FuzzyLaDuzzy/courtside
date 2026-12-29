import { expect, FIXTURES, test, watchLayoutShift } from './fixtures'

// The stories and moves are in src/test/news.ts.
const FIRST = /^Star guard out a week/

test.describe('News', () => {
  test('Home: three headlines under today\'s games, on the way to all of them', async ({ page }) => {
    await page.goto('/')
    const news = page.getByRole('region', { name: 'News' })
    await expect(news.getByTestId('news-story')).toHaveCount(3)
    await expect(news.getByTestId('news-story').first()).toContainText(FIRST)
    await news.getByRole('link', { name: 'All news' }).click()
    await expect(page).toHaveURL(/\/news$/)
    await expect(page.getByRole('heading', { name: 'News', level: 1 })).toBeVisible()
    await expect(page.getByTestId('news-story')).toHaveCount(4)
  })

  test('Home: the news waits for the scores, and nothing jumps when it arrives', async ({ page }) => {
    let scores = false
    let early = false
    page.on('response', (r) => r.url().includes('/scoreboard?dates=') && (scores = true))
    page.on('request', (r) => r.url().includes('/nba/news') && !scores && (early = true))
    await page.route(/\/nba\/news\?/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      await route.fallback()
    })
    await page.goto('/')
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    const yesterday = page.getByRole('heading', { name: 'Yesterday' })
    await expect(yesterday).toBeVisible()
    await page.waitForTimeout(600) // let the cards rise in
    const before = await yesterday.boundingBox()
    await expect(page.getByTestId('news-story')).toHaveCount(3)
    expect(early).toBe(false)
    expect(Math.abs((await yesterday.boundingBox())!.y - before!.y)).toBeLessThan(2)
  })

  test('Home: another day has no news block, and neither has a day ESPN sends none', async ({ page }) => {
    await page.goto('/?d=20261127')
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await expect(page.getByRole('region', { name: 'News' })).toHaveCount(0)
    await page.route(/\/nba\/news\?/, (route) => route.abort())
    await page.goto('/')
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await expect(page.getByRole('region', { name: 'News' })).toHaveCount(0)
  })

  test('a story opens here, with who it is about, and the full text on ESPN', async ({ page }) => {
    const asked: string[] = []
    page.on('request', (r) => r.url().includes('content.core') && asked.push(r.url()))
    await page.goto('/')
    await page.getByRole('region', { name: 'News' }).getByTestId('news-story').first().click()
    await expect(page).toHaveURL(/\/news\/3$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(FIRST)
    await expect(page).toHaveTitle(FIRST)
    const story = page.getByTestId('story')
    await expect(story).toContainText('Summary of story 3.')
    await expect(story).toContainText('By Robin Reporter, ESPN')
    const about = page.getByRole('region', { name: 'In this story' })
    await expect(about.getByRole('link')).toHaveText([/New York Knicks/, /Miami Heat/, /Jalen Brunson/]) // no Jets, no quarterback
    const full = page.getByRole('link', { name: 'Read the full story on ESPN' })
    await expect(full).toHaveAttribute('href', 'https://www.espn.com/nba/story/_/id/3/story')
    await expect(full).toHaveAttribute('target', '_blank')
    await expect(full).toHaveAttribute('rel', /noopener/)
    expect(asked).toEqual([]) // the list already had it

    await about.getByRole('link', { name: 'Jalen Brunson' }).click()
    await expect(page).toHaveURL(/\/player\/3934672$/)
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(FIRST)
  })

  test('back from a story: the list where it was left', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 420 })
    await page.goto('/news')
    const last = page.getByTestId('news-story').last()
    // Where it is when tapped: Playwright may scroll to get the story out from under the tab bar.
    await page.evaluate(() => addEventListener('click', () => (document.documentElement.dataset.left = String(scrollY)), { capture: true, once: true }))
    await last.click()
    const left = Number(await page.locator('html').getAttribute('data-left'))
    expect(left).toBeGreaterThan(50)
    await expect(page.getByTestId('story')).toBeVisible()
    expect(await page.evaluate(() => scrollY)).toBe(0)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(last).toBeVisible()
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(left)
  })

  test('a story by its address, also when the latest news no longer have it, or no one does', async ({ page }) => {
    await page.route(/\/nba\/news\?/, (route) => route.fulfill({ json: { articles: [] }, headers: { 'access-control-allow-origin': '*' } }))
    await page.goto('/news/7')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Veteran forward asks for a trade')
    await expect(page.getByRole('region', { name: 'In this story' })).toHaveCount(0) // about no one in particular
    await page.goto('/news/999')
    await expect(page.getByText('Story not found')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  })

  test('a story without ESPN: the copy from the list, or a way to try again', async ({ page }) => {
    await page.goto('/news')
    await expect(page.getByTestId('news-story')).toHaveCount(4)
    await page.waitForTimeout(2_500) // the copy is saved when the browser is idle
    let down = true
    await page.route(/api\.espn\.com/, (route) => (down ? route.abort() : route.fallback()))
    await page.goto('/news/3')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(FIRST)
    await page.goto('/news/1') // a preview, never in the list
    await expect(page.getByText("Couldn't load this story")).toBeVisible()
    down = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByText('Story not found')).toBeVisible()
  })

  test('trades alone, then every move by day; back and reload keep the choice', async ({ page }) => {
    await page.goto('/news')
    await page.getByRole('radio', { name: 'Trades' }).click()
    await expect(page.getByTestId('move')).toHaveCount(2)
    await expect(page.getByTestId('move').first()).toContainText('New York Knicks')
    await page.reload()
    await expect(page.getByTestId('move')).toHaveCount(2)
    await page.getByRole('radio', { name: 'All moves' }).click()
    await expect(page.getByTestId('move')).toHaveCount(5)
    await expect(page.getByRole('region', { name: 'Thursday, December 17' }).getByTestId('move')).toHaveCount(2)
    await page.getByTestId('move').nth(1).click()
    await expect(page).toHaveURL(/\/team\/18$/)
    await page.goBack()
    await expect(page.getByTestId('move')).toHaveCount(5)
  })

  test('without ESPN: a message and a way to try again, then the last copy when it fails later', async ({ page }) => {
    let down = true
    await page.route(/\/nba\/news\?/, (route) => (down ? route.abort() : route.fallback()))
    await page.goto('/news')
    await expect(page.getByText("Couldn't load the news")).toBeVisible()
    down = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('news-story')).toHaveCount(4)
    await page.waitForTimeout(2_500) // the copy is saved when the browser is idle
    down = true
    await page.reload()
    await expect(page.getByTestId('news-story')).toHaveCount(4)
  })

  test('fits: no text cut off, no sideways scroll, still while loading', async ({ page }) => {
    const shifted = await watchLayoutShift(page)
    for (const url of ['/news', '/news?show=moves', '/news/3']) {
      await page.goto(url)
      await expect(page.getByTestId(url.includes('moves') ? 'move' : url === '/news' ? 'news-story' : 'story').first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      expect(await shifted()).toBeLessThan(0.1)
    }
  })
})

test.describe("A team's trades and signings", () => {
  test('on its page: its own moves, and the trades written down for the other team', async ({ page }) => {
    await page.goto(`/team/${FIXTURES.team}`)
    const moves = page.getByTestId('team-moves')
    await expect(moves.getByTestId('team-move')).toHaveCount(3)
    await expect(moves.getByTestId('team-move').first()).toContainText('Acquired G Alex Sample')
    await expect(moves.getByTestId('team-move').first()).toContainText('Dec 17')
    await expect(moves.getByTestId('team-move').nth(1)).toContainText('Miami Heat: Traded G Lee Specimen')
    await moves.getByRole('link', { name: 'Miami Heat:' }).click()
    await expect(page).toHaveURL(/\/team\/14$/)
    await page.goBack()
    await moves.getByRole('link', { name: 'Every team' }).click()
    await expect(page.getByRole('radio', { name: 'All moves' })).toBeChecked()
  })

  test('without ESPN: a way to try again, and the rest of the page is there', async ({ page }) => {
    let down = true
    await page.route(/\/nba\/transactions\?/, (route) => (down ? route.abort() : route.fallback()))
    await page.goto(`/team/${FIXTURES.team}`)
    const moves = page.getByTestId('team-moves')
    await expect(moves).toContainText("Couldn't load trades and signings.")
    await expect(page.getByRole('heading', { name: 'Knicks', level: 1 })).toBeVisible()
    down = false
    await moves.getByRole('button', { name: 'Try again' }).click()
    await expect(moves.getByTestId('team-move')).toHaveCount(3)
  })
})
