import { expect, FIXTURES, test, watchLayoutShift } from './fixtures'

// The season, team and player stats come from the recorded fixtures (backend/tests/fixtures).

test.describe('Simulations', () => {
  test('playoff odds: a table per conference, and "what if" picks move them', async ({ page }) => {
    test.slow() // 10,000 simulated seasons, twice
    await page.goto('/standings/odds')
    const east = page.getByTestId('odds-east')
    // 10,000 simulated seasons in the browser: allow for a busy test machine.
    await expect(east.getByTestId('odds-row')).toHaveCount(15, { timeout: 30_000 })
    await expect(east).toContainText('%')

    await page.getByTestId('what-if-team').selectOption({ label: 'New York Knicks' })
    await page.getByRole('button', { name: 'Lose them all' }).click()
    await expect(page.getByText(/With your \d+ picks/)).toBeVisible({ timeout: 30_000 }) // another 10,000 seasons
    await expect(page.getByRole('button', { name: /Reset \d+/ })).toBeVisible()
    const knicks = east.getByTestId('odds-row').filter({ hasText: /Knicks|NY/ })
    await expect(knicks).toContainText('–') // can't make it from there

    await page.getByRole('button', { name: /Reset \d+/ }).click()
    await expect(page.getByText(/With your \d+ picks/)).toHaveCount(0)
  })

  test('playoff odds: the page holds still while the season simulates', async ({ page }) => {
    test.slow() // 10,000 simulated seasons
    const shifted = await watchLayoutShift(page)
    await page.goto('/standings/odds')
    await expect(page.getByTestId('odds-east').getByTestId('odds-row')).toHaveCount(15, { timeout: 30_000 })
    await page.waitForTimeout(500) // let the frame that swapped the table in report its shifts
    // Layout shift score: under 0.1 is "good"; the table arriving used to push the page 0.27.
    expect(await shifted()).toBeLessThan(0.02)
  })

  test('model check: last season replayed, opened from the odds page', async ({ page }) => {
    test.slow() // replays a season, then 4 x 5,000 simulated seasons
    await page.goto('/standings/odds')
    await page.getByTestId('odds-accuracy-link').click()
    await expect(page).toHaveURL(/\/standings\/accuracy$/)
    const tiles = page.getByTestId('backtest-tiles')
    await expect(tiles).toContainText('1,230', { timeout: 30_000 })
    await expect(tiles).toContainText('69%')
    await expect(page.getByTestId('calibration-chart')).toBeVisible()
    await expect(page.getByTestId('checkpoint-row')).toHaveCount(30, { timeout: 60_000 })
    await expect(page.getByTestId('checkpoint-summary')).toContainText('made the playoffs')
    await page.getByRole('radio', { name: 'Dec 1' }).click()
    await expect(page.getByTestId('checkpoint-row')).toHaveCount(30, { timeout: 60_000 })
  })

  test('standings, odds and lottery share one sub-navigation', async ({ page }) => {
    await page.goto('/standings')
    const nav = page.getByTestId('standings-nav')
    await nav.getByRole('link', { name: 'Lottery' }).click()
    await expect(page).toHaveURL(/\/standings\/lottery$/)
    await expect(page.getByTestId('lottery-row')).toHaveCount(14)
    await expect(page.getByTestId('lottery-odds')).toContainText('14.0%')

    await page.getByTestId('lottery-draw').click()
    await page.getByRole('button', { name: 'Skip' }).click({ timeout: 2_000 }).catch(() => {})
    await expect(page.getByTestId('lottery-pick')).toHaveCount(14)
    await expect(page.getByTestId('lottery-draw')).toHaveText(/Draw again/)
  })

  test('game page charts win probability and links to the simulator', async ({ page }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const card = page.getByTestId('win-probability')
    await expect(card.getByRole('heading', { name: 'Win probability' })).toBeVisible()
    await expect(card.getByTestId('win-probability-chart')).toBeVisible()
    await card.getByTestId('simulate-link').click()
    await expect(page).toHaveURL(/\/matchup\?away=14&home=18$/)
  })

  test('head-to-head: play a game to the end and simulate a thousand', async ({ page }) => {
    test.slow() // a thousand simulated games
    await page.goto('/matchup?away=14&home=18')
    await expect(page.getByTestId('sim-scoreboard')).toContainText('MIA', { timeout: 15_000 })
    await page.getByTestId('sim-play').click()
    await page.getByRole('button', { name: 'Skip to the end' }).click({ timeout: 2_000 }).catch(() => {})
    await expect(page.getByTestId('sim-status')).toHaveText(/^Final/)
    await expect(page.getByTestId('sim-feed').locator('li').first()).toContainText('End of')
    await expect(page.getByTestId('sim-box').first()).toBeVisible()

    await page.getByTestId('sim-many').click()
    const result = page.getByTestId('sim-many-result')
    await expect(result).toBeVisible()
    const [away, home] = await result.getByTestId('sim-win-pct').allTextContents()
    expect(Number.parseInt(away!) + Number.parseInt(home!)).toBeGreaterThanOrEqual(99)
    await expect(result.getByTestId('margin-histogram')).toBeVisible()
  })

  test('the simulator is reachable from the Teams page', async ({ page }) => {
    await page.goto('/teams')
    await page.getByTestId('teams-matchup-link').click()
    await expect(page).toHaveURL(/\/matchup$/)
    await expect(page.getByRole('heading', { name: 'Matchup sim' })).toBeVisible()
  })
})
