import type { Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

test.describe('Season series and injuries', () => {
  test('final: every meeting this season, no injury report', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const series = page.getByTestId('season-series')
    await expect(series).toContainText('MIA leads series 1-0')
    const games = series.getByTestId('series-game')
    await expect(games).toHaveCount(3)
    await expect(games.first()).toContainText('This game')
    // Today's injury report says nothing about a game already played.
    await expect(page.getByTestId('injuries')).toHaveCount(0)
  })

  test('live: the series, still no injury report', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.liveGame}`)
    await expect(page.getByTestId('season-series')).toContainText('WSH leads series 2-1')
    await expect(page.getByTestId('injuries')).toHaveCount(0)
  })
})

test.describe('Injury report before tip-off', () => {
  // The recorded pre-game summary shares the live game's id, so the server never serves it:
  // turn the live game back into an upcoming one, tipping off `hoursAhead` from now.
  const upcoming = (page: Page, hoursAhead: number, state = 'pre') =>
    page.route(`**/api/games/${FIXTURES.liveGame}`, async (route) => {
      const response = await route.fetch()
      const json = await response.json()
      json.game.status.state = state
      json.game.date = new Date(Date.now() + hoursAhead * 3_600_000).toISOString()
      await route.fulfill({ response, json })
    })

  test("shows today's report for a game about to start", async ({ page }) => {
    await upcoming(page, 2)
    await page.goto(`/game/${FIXTURES.liveGame}`)
    const injuries = page.getByTestId('injuries')
    await expect(injuries).toContainText('WSH')
    // Away team first: Orlando.
    await expect(injuries.getByTestId('injured-player').first()).toContainText('A. Morales')
    await expect(injuries.getByTestId('injured-player').first()).toContainText('Day-To-Day (Thumb)')
  })

  test("leaves it out for a game weeks away: today's report says nothing about it", async ({ page }) => {
    await upcoming(page, 24 * 30)
    await page.goto(`/game/${FIXTURES.liveGame}`)
    await expect(page.getByTestId('season-series')).toBeVisible()
    await expect(page.getByTestId('injuries')).toHaveCount(0)
  })

  test('no empty box score card waiting for tip-off; a postponed game still says why', async ({ page }) => {
    await upcoming(page, 2)
    await page.goto(`/game/${FIXTURES.liveGame}`)
    await expect(page.getByTestId('season-series')).toBeVisible()
    await expect(page.getByText('Box score at tip-off')).toHaveCount(0)

    await upcoming(page, 2, 'postponed')
    await page.reload()
    await expect(page.getByText('This game was postponed.')).toBeVisible()
  })
})
