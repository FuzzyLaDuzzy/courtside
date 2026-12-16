import { expect, FIXTURES, test } from './fixtures'

test.describe('Game', () => {
  test('final: line score, comparison, top performers and box score', async ({ page, isPhone }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    await expect(page.getByTestId('hero-score')).toHaveText(/108\s*–\s*105/)
    await expect(page.getByRole('heading', { name: 'Score by quarter' })).toBeVisible()
    await expect(page.getByTestId('comparison-row')).toHaveCount(5)
    await expect(page.getByTestId('top-performer')).toHaveCount(4)

    const tables = page.getByTestId('box-score')
    if (isPhone) {
      // One team at a time, switched with the toggle.
      await expect(tables).toHaveCount(1)
      await expect(page.getByText('Miami Heat box score')).toBeAttached()
      await page.getByRole('radiogroup', { name: 'Team', exact: true }).getByRole('radio', { name: 'NY' }).click()
      await expect(page.getByText('New York Knicks box score')).toBeAttached()
    } else {
      await expect(tables).toHaveCount(2)
    }
  })

  test('a table wider than the phone fades at the right edge until scrolled to the end', async ({ page, isPhone }) => {
    test.skip(!isPhone, 'the box score fits on a desktop')
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const scroller = page.getByTestId('box-score').locator('..')
    await expect(scroller).toHaveCSS('mask-image', /gradient/)
    const fade = () => scroller.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--fade-end')))
    await expect.poll(fade).toBeGreaterThan(20) // more columns off to the right
    await scroller.evaluate((el) => el.scrollTo({ left: el.scrollWidth }))
    await expect.poll(fade).toBe(0) // the last column is in view: nothing left to hint at
  })

  test('live: clock and quarter', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.liveGame}`)
    await expect(page.getByTestId('game-status').first()).toHaveText(/Q1 11:03/)
  })

  test('unknown game shows a not-found state', async ({ page }) => {
    await page.goto('/game/1')
    await expect(page.getByRole('heading', { name: 'Game not found' })).toBeVisible()
  })

  test('the game page comes straight from ESPN, asked once', async ({ page }) => {
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.goto(`/game/${FIXTURES.finalGame}`)
    await expect(page.getByTestId('hero-score')).toHaveText(/108\s*–\s*105/)
    await page.waitForLoadState('networkidle')

    expect(asked.filter((url) => /\/api\/games\/\d+(\?|$)/.test(url))).toEqual([]) // the AI recap (/story) may still ask
    expect(asked.filter((url) => url.includes(`/summary?event=${FIXTURES.finalGame}`))).toHaveLength(1)
  })

  test('when ESPN cannot be reached, the game page comes from the server', async ({ page }) => {
    await page.route(/^https:\/\/(site|site\.web|sports\.core)\.api\.espn\.com\//, (route) => route.abort())
    const fromServer = page.waitForRequest(new RegExp(`/api/games/${FIXTURES.finalGame}(\\?|$)`))
    await page.goto(`/game/${FIXTURES.finalGame}`)
    await fromServer
    await expect(page.getByTestId('hero-score')).toHaveText(/108\s*–\s*105/)
  })

  test('while the server is slow, the game page still arrives straight away', async ({ page }) => {
    // Every API request takes 8 seconds, like a sleeping free-tier server waking up.
    await page.route('**/api/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 8_000))
      await route.continue().catch(() => {}) // the page may be gone by then
    })
    // A first visit: nothing saved on the device, so the game can only have come from ESPN.
    await page.goto(`/game/${FIXTURES.finalGame}`)
    await expect(page.getByTestId('hero-score')).toHaveText(/108\s*–\s*105/, { timeout: 2_000 })
  })
})

test.describe('Player', () => {
  test('when ESPN cannot be reached and the server is slow, shows what was saved on the last visit', async ({ page }) => {
    test.slow()
    await page.goto(`/player/${FIXTURES.player}`)
    await expect(page.getByRole('heading', { name: /Brunson/ })).toBeVisible()
    // The copy is written when the browser is idle: wait for it, as a person does by not reloading at once.
    await page.waitForFunction((id) => Object.keys(localStorage).some((key) => key.startsWith('courtside:saved:') && key.endsWith(`:${id}`)), FIXTURES.player)

    // Without ESPN the page falls back to the server, which is waking up.
    await page.route(/^https:\/\/(site|site\.web|sports\.core)\.api\.espn\.com\//, (route) => route.abort())
    await page.route('**/api/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 8_000))
      await route.continue().catch(() => {}) // the page may be gone by then
    })
    await page.reload()
    await expect(page.getByRole('heading', { name: /Brunson/ })).toBeVisible({ timeout: 2_000 })
    await expect(page.getByTestId('slow-banner')).toContainText('showing what was saved', { timeout: 10_000 })
  })

  test('averages, points chart and last 10 games', async ({ page }) => {
    await page.goto(`/player/${FIXTURES.player}`)
    await expect(page.getByRole('heading', { name: /Brunson/ })).toBeVisible()
    await expect(page.getByTestId('season-averages')).toContainText('26.2')
    await expect(page.getByTestId('points-chart')).toBeVisible()
    await expect(page.getByTestId('game-log').locator('tbody tr')).toHaveCount(10)
  })
})

test.describe('Team', () => {
  test('record, last and next five, roster', async ({ page }) => {
    await page.goto(`/team/${FIXTURES.team}`)
    await expect(page.getByRole('heading', { name: 'Knicks' })).toBeVisible()
    await expect(page.getByText('12-7').first()).toBeVisible()
    await expect(page.getByTestId('team-game')).toHaveCount(10)
    await expect(page.getByTestId('roster').getByRole('link')).toHaveCount(6)
  })

  test('the players are listed once: the roster, or a tap away, their stats', async ({ page }) => {
    await page.goto(`/team/${FIXTURES.team}`)
    await expect(page.getByTestId('roster').getByRole('link')).toHaveCount(6)
    await expect(page.getByTestId('stats-player')).toHaveCount(0)
    await page.getByRole('radio', { name: 'Stats' }).click()
    await expect(page.getByTestId('stats-player').first()).toContainText('Brunson')
    await expect(page.getByTestId('roster')).toHaveCount(0)
  })
})

test.describe('Standings', () => {
  test('East and West tables', async ({ page, isPhone }) => {
    await page.goto('/standings')
    const east = page.getByTestId('standings-east')
    const west = page.getByTestId('standings-west')
    await expect(east.locator('tbody tr')).toHaveCount(15)
    await expect(east.locator('tbody tr').first()).toContainText('PHI')
    if (isPhone) {
      await expect(west).toHaveCount(0)
      await page.getByRole('radio', { name: 'West' }).click()
      await expect(west.locator('tbody tr').first()).toContainText('SA')
    } else {
      await expect(west.locator('tbody tr')).toHaveCount(15)
    }
  })
})

test.describe('Search', () => {
  test('teams appear instantly, players after a short pause', async ({ page }) => {
    await page.goto('/search')
    const input = page.getByTestId('search-input')
    await input.fill('kni')
    await expect(page.getByTestId('team-hit')).toHaveText(/New York Knicks/)
    await input.fill('leb')
    await expect(page.getByTestId('player-hit').first()).toContainText('LeBron James')
    await expect(page).toHaveURL(/\?q=leb/)
  })

  test('keyboard: Enter opens the highlighted result', async ({ page }) => {
    await page.goto('/search')
    const input = page.getByTestId('search-input')
    await input.fill('knicks')
    await expect(page.getByTestId('team-hit')).toHaveCount(1)
    await input.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/team/${FIXTURES.team}$`))
  })
})
