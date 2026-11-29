import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

// Logos and headshots are blocked (see fixtures.ts), so the screenshots show the
// team-coloured initials fallback and no ESPN artwork ends up in the repository.
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/screenshots')

async function shot(page: Page, name: string, project: string, fullPage = false) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500) // let page transitions settle
  await page.screenshot({ path: path.join(OUT, `${project}-${name}.png`), fullPage, animations: 'disabled' })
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

  if (project === 'desktop') {
    await page.goto(`/team/${FIXTURES.team}`)
    await expect(page.getByTestId('roster')).toBeVisible()
    await shot(page, 'team', project)

    await page.goto('/search?q=le')
    await expect(page.getByTestId('player-hit').first()).toBeVisible()
    await shot(page, 'search', project)

    await page.getByRole('button', { name: 'Switch to light mode' }).click()
    await page.goto(`/game/${FIXTURES.finalGame}`)
    await expect(page.getByTestId('hero-score')).toBeVisible()
    await shot(page, 'game-light', project)
  }
})
