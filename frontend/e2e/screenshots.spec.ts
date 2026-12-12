import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Locator, Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

// Logos and headshots are blocked (see fixtures.ts), so the screenshots show the
// team-coloured initials fallback and no ESPN artwork ends up in the repository.
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/screenshots')

async function shot(page: Page, name: string, project: string, fullPage = false) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500) // let page transitions settle
  await page.screenshot({ path: path.join(OUT, `${project}-${name}.png`), fullPage, animations: 'disabled' })
}

/** Just one card of a page (a chart or a table), for close-ups in the README. */
async function shotOf(locator: Locator, name: string, project: string) {
  await locator.scrollIntoViewIfNeeded()
  await locator.page().waitForLoadState('networkidle')
  await locator.page().waitForTimeout(500)
  await locator.screenshot({ path: path.join(OUT, `${project}-${name}.png`), animations: 'disabled' })
}

test('capture README screenshots', async ({ page }, testInfo) => {
  const project = testInfo.project.name

  await page.goto(`/team/${FIXTURES.team}`)
  await page.getByRole('button', { name: 'Add New York Knicks to favorites' }).click()

  await page.goto('/')
  await expect(page.getByTestId('game-card').first()).toBeVisible()
  await shot(page, 'home', project)

  await page.goto(`/game/${FIXTURES.finalGame}`)
  await expect(page.getByTestId('hero-score')).toBeVisible()
  await shot(page, 'game', project)
  await expect(page.getByTestId('shot-court').first()).toBeVisible()
  await shotOf(page.getByTestId('shot-chart'), 'shot-chart', project)

  await page.goto(`/player/${FIXTURES.player}`)
  await expect(page.getByTestId('points-chart')).toBeVisible()
  await shot(page, 'player', project)

  await page.goto('/standings')
  await expect(page.getByTestId('standings-east')).toBeVisible()
  await shot(page, 'standings', project)

  await page.goto('/players')
  await expect(page.getByTestId('leader-card').first()).toBeVisible()
  await shot(page, 'players', project)

  await page.goto('/teams')
  await expect(page.getByTestId('teams-east')).toBeVisible()
  await shot(page, 'teams', project)

  // Simulations (motion is reduced while capturing, so games and draws finish at once).
  await page.goto('/standings/odds')
  await expect(page.getByTestId('odds-row').first()).toBeVisible({ timeout: 60_000 })
  await shot(page, 'odds', project)

  await page.goto('/matchup?away=14&home=18')
  await page.getByTestId('sim-play').click()
  await expect(page.getByTestId('sim-status')).toHaveText(/^Final/)
  await page.getByTestId('sim-many').click()
  await expect(page.getByTestId('sim-many-result')).toBeVisible({ timeout: 60_000 })
  await shot(page, 'matchup', project)

  if (project === 'desktop') {
    await page.goto('/standings/lottery')
    await page.getByTestId('lottery-draw').click()
    await expect(page.getByTestId('lottery-pick')).toHaveCount(14)
    await shot(page, 'lottery', project)

    await page.goto('/standings/accuracy')
    await expect(page.getByTestId('checkpoint-row')).toHaveCount(30, { timeout: 120_000 })
    await shot(page, 'accuracy', project)

    await page.goto(`/game/${FIXTURES.finalGame}`)
    await shotOf(page.getByTestId('win-probability'), 'win-probability', project)

    await page.goto(`/team/${FIXTURES.team}`)
    await expect(page.getByTestId('roster')).toBeVisible()
    await shot(page, 'team', project)
    await page.getByRole('radio', { name: 'Stats' }).click()
    await expect(page.getByTestId('stats-player').first()).toBeVisible()
    await shotOf(page.locator('#player-stats'), 'team-stats', project)

    await page.goto(`/player/${FIXTURES.player}`)
    await expect(page.getByTestId('career-row').first()).toBeVisible()
    await shotOf(page.getByTestId('career'), 'career', project)

    await page.goto('/search?q=le')
    await expect(page.getByTestId('player-hit').first()).toBeVisible()
    await shot(page, 'search', project)

    await page.getByRole('button', { name: 'Switch to light mode' }).click()
    await page.goto(`/game/${FIXTURES.finalGame}`)
    await expect(page.getByTestId('hero-score')).toBeVisible()
    await shot(page, 'game-light', project)
  }
})
