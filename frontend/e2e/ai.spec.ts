import { expect, FIXTURES, test } from './fixtures'

// The test backend runs the "fake" AI provider: deterministic demo text built from the same facts a real model gets.

test.describe('AI', () => {
  test('game page shows an AI recap that links to Ask about this game', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const card = page.getByTestId('story-card')
    await expect(card.getByRole('heading', { name: 'AI recap' })).toBeVisible({ timeout: 15_000 })
    await expect(card.getByTestId('story-text')).toContainText('Miami Heat (MIA, 11-7) at New York Knicks')
    await expect(card).toContainText('courtside-demo')

    await card.getByRole('link', { name: 'Ask about this game' }).click()
    await expect(page).toHaveURL(new RegExp(`/ask\\?game=${FIXTURES.finalGame}$`))
    await expect(page.getByTestId('ask-context')).toContainText('About MIA @ NY')
  })

  test('live game gets a running take', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.liveGame}`)
    await expect(page.getByTestId('story-card').getByRole('heading', { name: 'AI take: so far' })).toBeVisible()
  })

  test('ask questions: suggestion, typed question, clear', async ({ page }) => {
    await page.goto('/ask')
    await page.getByTestId('suggestions').getByRole('button').first().click()
    const answers = page.getByTestId('answer')
    await expect(answers).toHaveCount(1)
    await expect(answers.first()).toContainText('Demo answer to “Who leads the league in scoring?”')

    const input = page.getByTestId('ask-input')
    await input.fill('Which teams are best in the West?')
    await input.press('Enter')
    await expect(answers).toHaveCount(2)
    await expect(answers.nth(1)).toContainText('Which teams are best in the West?')
    await expect(input).toHaveValue('')

    await page.getByRole('button', { name: 'Clear' }).click()
    await expect(page.getByTestId('exchange')).toHaveCount(0)
    await expect(page.getByTestId('suggestions')).toBeVisible()
  })

  test('player and team pages open Ask with their context', async ({ page }) => {
    await page.goto(`/player/${FIXTURES.player}`)
    await page.getByTestId('ask-link').click()
    await expect(page.getByTestId('ask-context')).toContainText('About Jalen Brunson')
    await page.getByRole('button', { name: 'Ask about everything instead' }).click()
    await expect(page.getByTestId('ask-context')).toHaveCount(0)

    await page.goto(`/team/${FIXTURES.team}`)
    await page.getByTestId('ask-link').click()
    await expect(page).toHaveURL(new RegExp(`/ask\\?team=${FIXTURES.team}$`))
    await expect(page.getByTestId('ask-context')).toContainText('About New York Knicks')
  })
})
