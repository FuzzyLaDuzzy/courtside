import type { Locator } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

/** Text inside `area` too wide for its box: cut off with an ellipsis, or spilling out of it. */
const cutOff = (area: Locator) =>
  area.evaluate((root) =>
    [...root.querySelectorAll('*')]
      .filter((el) => !el.children.length && !el.closest('.sr-only') && el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim()),
  )

test.describe('Text that fits', () => {
  test('team names in the search page grid', async ({ page }) => {
    await page.goto('/search')
    const grid = page.getByRole('region', { name: 'Browse teams' })
    await expect(grid.getByRole('link')).toHaveCount(30)
    expect(await cutOff(grid)).toEqual([])
  })

  test('top performers: names and shooting lines', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const cards = page.getByTestId('top-performer')
    await expect(cards).toHaveCount(4)
    for (const card of await cards.all()) expect(await cutOff(card)).toEqual([])
  })

  test("a player's draft line", async ({ page }) => {
    await page.goto(`/player/${FIXTURES.player}`)
    const facts = page.locator('dl').filter({ has: page.getByText('Draft', { exact: true }) })
    await expect(facts).toContainText('Rd 2')
    expect(await cutOff(facts)).toEqual([])
  })
})
