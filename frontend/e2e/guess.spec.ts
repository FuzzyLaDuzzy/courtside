import type { Page } from '@playwright/test'
import { leagueToday } from '../src/lib/dates'
import { expect, test, watchLayoutShift } from './fixtures'

const today = leagueToday()
/** ESPN's list of players, which only this page reads: two teams' worth, as in the recorded season stats. */
const BIOS: [id: string, height: number, age: number][] = [
  ['3934672', 74, 30], // Brunson, NY guard
  ['3934719', 79, 29], // Anunoby, NY forward
  ['4066261', 81, 29], // Adebayo, MIA center
  ['3136195', 84, 31], // Towns, NY center
  ['4278053', 72, 28], // Davion Mitchell, MIA guard
  ['6475', 77, 36], // Klay Thompson, MIA guard
  ['3914044', 76, 29], // Shamet, NY guard
  ['4601025', 77, 25], // Larsson, MIA guard
  ['3059319', 79, 31], // Wiggins, MIA forward
  ['3147657', 78, 30], // Bridges, NY guard
]

/** Today's player is Brunson. */
async function open(page: Page, { guesses = [] as string[] } = {}) {
  await page.route(/\/v3\/sports\/basketball\/nba\/athletes\?/, (route) =>
    route.fulfill({ json: { items: BIOS.map(([id, height, age]) => ({ id, height, age })) }, headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.addInitScript(
    (saved) => localStorage.getItem('courtside:guesses') ?? localStorage.setItem('courtside:guesses', saved),
    JSON.stringify({ [today]: { answer: '3934672', guesses } }),
  )
}
const box = (page: Page) => page.getByRole('combobox', { name: 'Guess a player' })
const rows = (page: Page) => page.getByTestId('guess')
/** What the tiles of a guess say, in words. */
const tiles = (page: Page, n: number) => rows(page).nth(n).getByRole('listitem')

test.describe('Guess the player', () => {
  test('from Home: hints, the right player, the record and sharing', async ({ page, isPhone, context }) => {
    await open(page)
    await page.goto('/')
    await (isPhone ? page.getByRole('main') : page.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Guess the player' }).click()
    await expect(page.getByRole('heading', { name: 'Guess the player', level: 1 })).toBeVisible()
    await expect(page.getByText('8 guesses left')).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText('Brunson')

    await box(page).fill('ade')
    await expect(page.getByRole('option')).toHaveText(['Bam Adebayo'])
    await page.getByRole('option').click()
    await expect(tiles(page, 0)).toHaveText([/Team MIA: wrong, but the same conference/, /Position C: wrong/, /Height 6'9": wrong, the player is shorter/, /Age 29: close, the player is older/])
    await expect(page.getByText('7 guesses left')).toBeVisible()

    // By keyboard, and nobody twice.
    await box(page).fill('ade')
    await expect(page.getByText('No player by that name')).toBeVisible()
    await box(page).fill('mi')
    await expect(page.getByRole('option')).toHaveText(['Davion Mitchell', 'Mikal Bridges'])
    await box(page).press('ArrowDown')
    await box(page).press('Enter')
    await expect(rows(page).first()).toContainText('Mikal Bridges') // newest first
    await expect(tiles(page, 0).nth(3)).toHaveText(/Age 30: right/)

    await box(page).fill('brun')
    await box(page).press('Enter')
    const result = page.getByRole('region', { name: 'Jalen Brunson' })
    await expect(result).toContainText('You got it in 3')
    await expect(box(page)).toHaveCount(0)
    await expect(page.getByTestId('guess-record')).toHaveText(/Played\s*1\s*Won\s*1\s*In a row\s*1/)

    // The Share sheet only opens on phones, and not in tests: here it's the clipboard.
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }))
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    const shared = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '')
    expect(shared).toMatch(/^Courtside: guess the player, \w+ \d+\n3\/8\n🟨⬛⬛🟨\n🟩🟩⬛🟩\n🟩🟩🟩🟩\nhttps?:\/\/\S+\/guess$/u)

    await page.reload()
    await expect(result).toContainText('You got it in 3')
    await expect(rows(page)).toHaveCount(3)
    await result.getByRole('link', { name: 'Jalen Brunson' }).click()
    await expect(page).toHaveURL(/\/player\/3934672$/)
  })

  test('the eighth wrong guess shows who it was', async ({ page }) => {
    await open(page, { guesses: BIOS.slice(1, 8).map(([id]) => id) })
    await page.goto('/guess')
    await expect(page.getByText('1 guess left')).toBeVisible()
    await box(page).fill('wiggins')
    await box(page).press('Enter')
    await expect(page.getByRole('region', { name: 'Jalen Brunson' })).toContainText('Out of guesses')
    await expect(page.getByTestId('guess-record')).toHaveText(/Played\s*1\s*Won\s*0\s*In a row\s*0/)
  })

  test("says so when the players can't be read, and tries again", async ({ page }) => {
    await open(page)
    let down = true
    await page.route(/\/v3\/sports\/basketball\/nba\/athletes\?/, (route) => (down ? route.abort() : route.fallback()))
    await page.goto('/guess')
    await expect(page.getByText("Couldn't load the players")).toBeVisible()
    down = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(box(page)).toBeVisible()
  })

  test('fits: no text cut off, no sideways scroll, still while loading', async ({ page }) => {
    const shifted = await watchLayoutShift(page)
    await open(page, { guesses: BIOS.slice(1, 8).map(([id]) => id) })
    await page.goto('/guess')
    await expect(rows(page)).toHaveCount(7)
    await page.waitForTimeout(500)
    expect(await shifted()).toBeLessThan(0.02)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    const cut = await page.getByRole('main').evaluate((root) =>
      [...root.querySelectorAll('*:not(.sr-only)')].filter((el) => !el.children.length && el.scrollWidth > el.clientWidth + 1 && el.clientWidth).map((el) => el.textContent?.trim()),
    )
    expect(cut).toEqual([])
  })
})
