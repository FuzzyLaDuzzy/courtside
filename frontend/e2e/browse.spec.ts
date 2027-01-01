import { expect, FIXTURES, test } from './fixtures'

test.describe('Teams', () => {
  test('all 30 teams by conference, followable', async ({ page }) => {
    await page.goto('/teams')
    await expect(page.getByTestId('teams-east').getByTestId('team-card')).toHaveCount(15)
    await expect(page.getByTestId('teams-west').getByTestId('team-card')).toHaveCount(15)

    await page.getByRole('button', { name: 'Add New York Knicks to favorites' }).click()
    await expect(page.getByRole('heading', { name: 'Your teams' })).toBeVisible()

    await page.getByTestId('teams-east').getByTestId('team-card').filter({ hasText: 'Knicks' }).click()
    await expect(page).toHaveURL(/\/team\/18$/)
  })
})

test.describe('Players', () => {
  test('league leaders by category', async ({ page }) => {
    await page.goto('/players')
    const cards = page.getByTestId('leader-card')
    await expect(cards.first()).toContainText('Points per game', { ignoreCase: true })
    await expect(cards.first()).toContainText('Luka Doncic')
    await expect(cards).toHaveCount(7)

    const first = cards.first()
    await expect(first.locator('ol li')).toHaveCount(4) // #2-#5 under the spotlight
    // The recorded fixture has the top 5 only, so there is nothing to expand.
    await expect(first.getByRole('button', { name: /Show top/ })).toHaveCount(0)
  })

  test('a leader opens the player page', async ({ page }) => {
    await page.goto('/players')
    await page.getByTestId('leader-card').first().getByRole('link').first().click()
    await expect(page).toHaveURL(/\/player\/\d+$/)
  })
})

test.describe('Navigation', () => {
  test('desktop sidebar lists every section; phones use five tabs and a search icon', async ({ page, isPhone }) => {
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true })
    // AI is on in tests; its entry appears once the server confirms it.
    await expect(isPhone ? page.getByTestId('top-ask') : nav.getByRole('link', { name: 'Ask Courtside' })).toBeVisible()
    const labels = (await nav.getByRole('link').allTextContents()).map((t) => t.trim())
    if (isPhone) {
      expect(labels).toEqual(['Home', 'Teams', 'Players', 'Standings', 'Favorites'])
      await page.getByTestId('top-search').click()
      await expect(page).toHaveURL(/\/search$/)
    } else {
      expect(labels).toEqual(['Home', 'Last night', 'Teams', 'Players', 'Standings', 'News', 'Picks', 'Guess the player', 'Matchup sim', 'Search', 'Favorites', 'Ask Courtside'])
      await nav.getByRole('link', { name: 'Players' }).click()
      await expect(page).toHaveURL(/\/players$/)
    }
  })
})

test.describe('A tapped photo or logo', () => {
  for (const [name, path] of [
    ['player', `/player/${FIXTURES.player}`],
    ['team', `/team/${FIXTURES.team}`],
  ] as const) {
    test(`lands where it stays once the ${name} has loaded`, async ({ page }) => {
      let answer = () => {}
      const held = new Promise<void>((resolve) => (answer = resolve))
      await page.route(/api\.espn\.com\/|\/api\//, async (route) => {
        await held
        await route.fallback()
      })
      await page.goto(path)
      const landing = page.locator('[data-morph-hero]')
      await expect(page.getByTestId(`${name}-skeleton`)).toBeVisible()
      await page.waitForTimeout(500) // the page has stopped moving in
      const loading = (await landing.boundingBox())!

      answer()
      await expect(page.getByTestId(`${name}-skeleton`)).toHaveCount(0)
      const loaded = (await landing.boundingBox())!
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(loaded[side] - loading[side]), side).toBeLessThan(8)
      }
    })
  }
})
