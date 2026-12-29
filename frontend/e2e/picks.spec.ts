import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { leagueToday, shiftDay } from '../src/lib/dates'
import { expect, FIXTURES, test, watchLayoutShift } from './fixtures'

const today = leagueToday()
const yesterday = shiftDay(today, -1)

/** Today's games are still to come (the recorded today has live ones): the first tips off `minutes` from now. */
async function upcoming(page: Page, minutes = 120) {
  const day = JSON.parse(readFileSync(new URL('../../backend/tests/fixtures/scoreboard_pre.json', import.meta.url), 'utf8'))
  day.events.forEach((event: { date: string; competitions: { date: string }[] }, i: number) => {
    event.date = event.competitions[0]!.date = new Date(Date.now() + (minutes + i * 30) * 60_000).toISOString()
  })
  await page.route(new RegExp(`/nba/scoreboard\\?.*dates=${today}(&|$)`), (route) => route.fulfill({ json: day, headers: { 'access-control-allow-origin': '*' } }))
}

const card = (page: Page, team: string) => page.getByTestId('pick-card').filter({ hasText: team })

test.describe('Picks', () => {
  test('from Home: pick a winner, see what the model thinks, change it, take it back', async ({ page }) => {
    await upcoming(page)
    await page.goto('/')
    await page.getByRole('link', { name: 'Your picks' }).click()
    await expect(page.getByRole('heading', { name: 'Picks', level: 1 })).toBeVisible()
    await expect(page.getByTestId('pick-card')).toHaveCount(3)
    const game = card(page, 'WSH')
    const wizards = game.getByRole('button', { name: 'Washington Wizards' })
    const magic = game.getByRole('button', { name: 'Orlando Magic' })
    await expect(game.getByTestId('pick-line')).toHaveText('Who wins?')

    await wizards.click()
    await expect(wizards).toHaveAttribute('aria-pressed', 'true')
    await expect(game.getByTestId('pick-line')).toHaveText(/^The model (agrees:|says) (WSH|ORL) \d\d%$/)
    const [, favorite] = /(WSH|ORL)/.exec((await game.getByTestId('pick-line').textContent())!)!
    await expect(page.getByText('1 of 3 picked')).toBeVisible()
    await expect(card(page, 'CHA').getByTestId('pick-line')).toHaveText('Who wins?')

    await magic.click()
    await expect(wizards).toHaveAttribute('aria-pressed', 'false')
    await expect(game.getByTestId('pick-line')).toContainText(favorite === 'ORL' ? 'The model agrees: ORL' : 'The model says WSH')
    await page.reload()
    await expect(magic).toHaveAttribute('aria-pressed', 'true')

    await magic.click()
    await expect(game.getByTestId('pick-line')).toHaveText('Who wins?')
    await expect(page.getByText('0 of 3 picked')).toBeVisible()
  })

  test("the results that came in since: who was right, and the record", async ({ page }) => {
    // MIA 108 @ NY 105, yesterday.
    const picks = { [FIXTURES.finalGame]: { day: yesterday, side: 'away', model: 0.6, winner: null } }
    await page.addInitScript((saved) => localStorage.getItem('courtside:picks') ?? localStorage.setItem('courtside:picks', saved), JSON.stringify(picks))
    await page.goto('/picks')
    const record = page.getByTestId('pick-record')
    await expect(record).toContainText('You1–0100% right')
    await expect(record).toContainText('The model0–10% right')
    await page.goto(`/picks?d=${yesterday}`)
    await expect(card(page, 'MIA').getByTestId('pick-line')).toHaveText("You were right, the model wasn't")
    await expect(card(page, 'MIA').getByRole('button', { name: 'Miami Heat' })).toBeDisabled()
  })

  test('closed once a game has started', async ({ page }) => {
    await page.goto('/picks')
    await expect(page.getByTestId('pick-line').first()).toHaveText('No pick')
    for (const button of await page.getByTestId('pick-card').getByRole('button').all()) await expect(button).toBeDisabled()
  })

  test('closed at tip-off, before the scores say so', async ({ page }) => {
    await upcoming(page, 0.1) // 6 seconds
    await page.goto('/picks')
    const wizards = card(page, 'WSH').getByRole('button', { name: 'Washington Wizards' })
    await expect(wizards).toBeEnabled({ timeout: 4_000 })
    await expect(wizards).toBeDisabled({ timeout: 20_000 })
    await expect(card(page, 'WSH').getByTestId('pick-line')).toHaveText('Picks are closed')
  })

  test('fits: no text cut off, no sideways scroll, still while loading', async ({ page }) => {
    await upcoming(page)
    const shifted = await watchLayoutShift(page)
    await page.goto('/picks')
    await expect(page.getByTestId('pick-card')).toHaveCount(3)
    await page.waitForTimeout(500)
    expect(await shifted()).toBeLessThan(0.02)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
