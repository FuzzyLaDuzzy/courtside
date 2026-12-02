import { expect, FIXTURES, test } from './fixtures'

test.describe('Game ratings and runs', () => {
  test('a great finished game gets a badge on Scores, and its page says why', async ({ page }) => {
    await page.goto(`/?d=${FIXTURES.finalDay}`)
    const card = page.getByTestId('game-card').filter({ hasText: 'Knicks' })
    await expect(card.getByTestId('game-flair')).toContainText(/Instant classic\s*8\.8/)
    await expect(card).toHaveAttribute('aria-label', /rated 8\.8 out of 10/)

    await card.click()
    const rating = page.getByTestId('game-rating')
    await expect(rating).toContainText('Instant classic')
    await expect(rating).toContainText('8.8')
    await expect(rating).toContainText('Down to the wire')

    // The biggest runs, in words, and shaded on the chart (one band each).
    const runs = page.getByTestId('game-runs').locator('li')
    await expect(runs.first()).toContainText(/(MIA|NY) \d+–\d+ run/)
    await expect(runs.first()).toContainText(/Q\d .+ · (up|down) \d+|tied/)
    await expect(page.getByTestId('chart-band')).toHaveCount(await runs.count())
  })

  test('a card never shows a rating that contradicts its own status', async ({ page }) => {
    // The recorded "live" scoreboard shows this game in the 3rd quarter, while its play-by-play is
    // final: today's card stays a live card, and yesterday's (final) card of the same game is rated.
    await page.goto('/')
    const today = page.locator('section[aria-labelledby="games-heading"]').getByTestId('game-card').filter({ hasText: 'Knicks' })
    await expect(today.getByTestId('game-status')).toHaveText(/Q3/)
    await expect(today.getByTestId('game-flair')).toHaveCount(0)
    const yesterday = page.locator('section[aria-labelledby="yesterday-heading"]').getByTestId('game-card').filter({ hasText: 'Knicks' })
    await expect(yesterday.getByTestId('game-flair')).toContainText('Instant classic')
  })
})
