import { expect, FIXTURES, test } from './fixtures'

test.describe('Play-by-play', () => {
  test('newest play first, by quarter, with a scoring-only switch', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const card = page.getByTestId('play-by-play')
    await card.scrollIntoViewIfNeeded()
    const quarters = card.getByRole('radiogroup', { name: 'Play-by-play quarter' })
    const rows = card.getByTestId('play')

    // Opens on the last quarter, the final play on top.
    await expect(quarters.getByRole('radio', { name: 'Q4' })).toHaveAttribute('aria-checked', 'true')
    await expect(rows.first()).toContainText('Jalen Brunson misses 25-foot three point pullup jump shot')

    // Scoring plays only, with the score after each.
    await card.getByRole('radio', { name: 'Scoring' }).click()
    await expect(rows.first()).toContainText('Pelle Larsson makes dunk')
    await expect(rows.first().getByTestId('play-score')).toHaveText(/108\s*–\s*105/)

    await card.getByRole('radio', { name: 'All plays' }).click()
    await quarters.getByRole('radio', { name: 'Q1' }).click()
    await expect(rows).toHaveCount(51)
  })

  test('a quarter with no baskets yet says so', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.liveGame}`)
    const card = page.getByTestId('play-by-play')
    await card.getByRole('radio', { name: 'Scoring' }).click()
    await expect(card).toContainText('No scoring plays in Q1.')
  })
})
