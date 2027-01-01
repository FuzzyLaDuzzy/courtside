import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { formatDay, leagueToday, shiftDay } from '../src/lib/dates'
import { expect, FIXTURES, test, watchLayoutShift } from './fixtures'

const today = leagueToday()
const yesterday = shiftDay(today, -1)
const longDate = (day: string) => formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' }, 'en-US')

const answer = (page: Page, url: RegExp, json: unknown, status = 200) =>
  page.route(url, (route) => route.fulfill({ status, json: json as object, headers: { 'access-control-allow-origin': '*' } }))
const recorded = (name: string) => JSON.parse(readFileSync(new URL(`../../backend/tests/fixtures/${name}.json`, import.meta.url), 'utf8'))

/** The recorded calendar knows nothing of when the tests run: a yesterday without games would send "last night" further back. */
async function gamesOn(page: Page, day: string) {
  const board = recorded('scoreboard_final')
  board.leagues[0].calendar = [`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T08:00Z`]
  await answer(page, /\/nba\/scoreboard$/, board)
}

// Yesterday's recorded games: MIA 108 @ NY 105 is the one with a summary, and NY had a 65% chance at tip-off.
test.describe('Last night', () => {
  test('from Home: who played best, the game to watch, the upset and the picks', async ({ page, isPhone }) => {
    await gamesOn(page, yesterday)
    const picks = { [FIXTURES.finalGame]: { day: yesterday, side: 'away', model: 0.6, winner: null } }
    await page.addInitScript((saved) => localStorage.setItem('courtside:picks', saved), JSON.stringify(picks))
    await page.goto('/')
    await (isPhone ? page.getByRole('main') : page.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Last night' }).click()
    await expect(page.getByRole('heading', { name: 'Last night', level: 1 })).toBeVisible()
    await expect(page.getByText(longDate(yesterday)).first()).toBeVisible() // today's recorded games are still on

    const best = page.getByRole('region', { name: 'Best performances' }).getByRole('link')
    await expect(best).toHaveCount(8)
    await expect(best.first()).toContainText('Bam Adebayo')
    await expect(best.first()).toContainText('25')
    await expect(best.first()).toContainText('7 REB · 0 AST')
    await expect(best.first()).toContainText('MIA beat NY 108–105')
    await expect(best.nth(1)).toContainText('Jalen Brunson')
    await expect(best.first().locator('[data-morph^="player:"]')).toHaveCount(1) // the one that flies to the player's page

    const game = page.getByRole('region', { name: 'Game of the night' })
    await expect(game.getByTestId('game-card')).toContainText('Instant classic')
    await expect(game).toContainText('Also the biggest upset: MIA had a 35% chance at tip-off.')
    await expect(page.getByRole('region', { name: 'Biggest upset' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Your picks' })).toContainText('You got 1 of 1. The model got 0 of 1.')

    await best.nth(1).click()
    await expect(page).toHaveURL(/\/player\/3934672$/)
  })

  test("is today's games once they are all over", async ({ page }) => {
    await answer(page, new RegExp(`/nba/scoreboard\\?.*dates=${today}(&|$)`), recorded('scoreboard_final'))
    await page.goto('/last-night')
    await expect(page.getByText(longDate(today)).first()).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Last night', level: 1 })).toBeVisible()
  })

  test('another day, and a day with nothing finished', async ({ page }) => {
    await page.goto(`/last-night?d=${FIXTURES.finalDay}`)
    await expect(page.getByRole('heading', { name: 'Recap', level: 1 })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Your picks' })).toContainText("You didn't pick any of these games.")
    await page.goto(`/last-night?d=${today}`)
    await expect(page.getByText('Nothing to recap yet')).toBeVisible()
  })

  test('says so when the summaries fail, and tries again', async ({ page }) => {
    let down = true
    await page.route(/\/nba\/summary\?/, (route) => (down ? route.abort() : route.fallback()))
    await page.goto('/last-night')
    await expect(page.getByText("Couldn't load the recap")).toBeVisible()
    down = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('region', { name: 'Best performances' })).toBeVisible()
  })

  test('fits: no text cut off, no sideways scroll, still while loading', async ({ page }) => {
    const shifted = await watchLayoutShift(page)
    await page.goto('/last-night')
    const best = page.getByRole('region', { name: 'Best performances' })
    await expect(best.getByRole('link')).toHaveCount(8)
    await page.waitForTimeout(500)
    expect(await shifted()).toBeLessThan(0.02)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    const cut = await best.evaluate((root) =>
      [...root.querySelectorAll('*')].filter((el) => !el.children.length && el.scrollWidth > el.clientWidth + 1 && el.clientWidth).map((el) => el.textContent?.trim()),
    )
    expect(cut).toEqual([])
  })
})
