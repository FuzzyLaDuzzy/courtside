import type { Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

// Career seasons and last season's roster come from backend/tests/fixtures
// (athlete_stats*.json, player_stats*.json, team_record_2026.json).

/** The numbers in one column of the team stats table (nth-child counts the player cell as 1). */
async function column(page: Page, child: number): Promise<number[]> {
  const cells = await page.getByTestId('stats-player').locator(`td:nth-child(${child})`).allTextContents()
  return cells.map((text) => Number.parseFloat(text))
}

test.describe('Past seasons and player stats', () => {
  test("player career by season, with playoffs, linking to that season's roster", async ({ page }) => {
    await page.goto(`/player/${FIXTURES.player}`)
    const career = page.getByTestId('career')
    await expect(career.getByTestId('career-row')).toHaveCount(9)
    await expect(career.getByTestId('career-row').first()).toContainText('26.2')
    await expect(career.locator('tfoot')).toContainText('580')

    await career.getByRole('radio', { name: 'Playoffs' }).click()
    await expect(career.getByTestId('career-row').first()).toContainText('NY')

    await career.getByRole('radio', { name: 'Regular season' }).click()
    await career.getByTestId('career-row').filter({ hasText: '2025-26' }).getByRole('link').click()
    await expect(page).toHaveURL(new RegExp(`/team/${FIXTURES.team}\\?season=2026$`))
    await expect(page.getByTestId('season-note')).toContainText('53-29')
    await expect(page.getByTestId('stats-player').filter({ hasText: 'Brunson' })).toBeVisible()
  })

  test('team player stats: sort by any column, and switch seasons', async ({ page }) => {
    await page.goto(`/team/${FIXTURES.team}`)
    await page.getByRole('radio', { name: 'Stats' }).click()
    await expect(page.getByRole('heading', { name: 'Player stats', exact: true })).toBeVisible()
    await expect(page.getByTestId('stats-player').first()).toContainText('Brunson') // points by default

    await page.getByTestId('sort-reb').click()
    const rebounds = await column(page, 5)
    expect(rebounds.length).toBeGreaterThan(5)
    expect(rebounds).toEqual([...rebounds].sort((a, b) => b - a))
    await page.getByTestId('sort-reb').click() // again: smallest first
    const ascending = await column(page, 5)
    expect(ascending).toEqual([...ascending].sort((a, b) => a - b))

    const picker = page.getByTestId('stats-season')
    await picker.selectOption('2026')
    await expect(page).toHaveURL(/season=2026$/)
    await expect(page.getByRole('heading', { name: '2025-26 player stats' })).toBeVisible()
    await expect(page.getByTestId('season-note')).toContainText('53-29')

    await picker.selectOption({ index: 0 })
    await expect(page).toHaveURL(new RegExp(`/team/${FIXTURES.team}$`))
    await expect(page.getByRole('heading', { name: 'Player stats', exact: true })).toBeVisible()
    await page.getByRole('radio', { name: 'Roster' }).click()
    await expect(page.getByTestId('roster').getByRole('link')).toHaveCount(6) // today's roster is unchanged
  })
})
