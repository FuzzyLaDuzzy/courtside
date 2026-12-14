import type { Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

// The everyday screens read ESPN themselves, so none of them waits for a sleeping server.
// (Scores are in home.spec.ts and the game page in details.spec.ts.)

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
const WEB = 'https://site.web.api.espn.com/apis'
const ATHLETE = `${WEB}/common/v3/sports/basketball/nba/athletes/${FIXTURES.player}`
const TEAM = `${SITE}/teams/${FIXTURES.team}`
const TEAM_REQUESTS = [`${TEAM}/`, `${TEAM}/roster`, `${TEAM}/schedule`, `${TEAM}/schedule?seasontype=3`]

interface Screen {
  name: string
  open: (page: Page) => Promise<unknown>
  /** What the screen asks ESPN, each exactly once. */
  espn: string[]
  /** The server endpoints it used to wait for, never asked now (other server requests may be). */
  server: string[]
  ready: (page: Page, timeout?: number) => Promise<void>
}

const SCREENS: Screen[] = [
  {
    name: 'the player page',
    open: (page) => page.goto(`/player/${FIXTURES.player}`),
    espn: [ATHLETE, `${ATHLETE}/overview`, `${ATHLETE}/gamelog`],
    server: [`/api/players/${FIXTURES.player}`],
    ready: (page, timeout) => expect(page.getByRole('heading', { name: /Brunson/ })).toBeVisible({ timeout }),
  },
  {
    name: 'the team page',
    open: (page) => page.goto(`/team/${FIXTURES.team}`),
    espn: TEAM_REQUESTS,
    server: [`/api/teams/${FIXTURES.team}`],
    ready: (page, timeout) => expect(page.getByRole('heading', { name: 'Knicks' })).toBeVisible({ timeout }),
  },
  {
    name: 'the full schedule',
    open: (page) => page.goto(`/team/${FIXTURES.team}/schedule`),
    espn: TEAM_REQUESTS,
    server: [`/api/teams/${FIXTURES.team}/schedule`],
    ready: (page, timeout) => expect(page.getByTestId('team-game')).toHaveCount(14, { timeout }),
  },
  {
    name: 'the standings',
    open: (page) => page.goto('/standings'),
    espn: [`${WEB}/v2/sports/basketball/nba/standings`],
    server: ['/api/standings'],
    ready: (page, timeout) => expect(page.getByTestId('standings-east').locator('tbody tr')).toHaveCount(15, { timeout }),
  },
  {
    name: 'the leaders',
    open: (page) => page.goto('/players'),
    espn: ['https://site.api.espn.com/apis/site/v3/sports/basketball/nba/leaders'],
    server: ['/api/leaders'],
    ready: (page, timeout) => expect(page.getByTestId('leader-card').first()).toContainText('Luka Doncic', { timeout }),
  },
  {
    name: 'search',
    open: async (page) => {
      await page.goto('/search')
      await page.getByTestId('search-input').fill('leb')
    },
    espn: [`${WEB}/common/v3/search?query=leb&limit=12&mode=prefix&type=player&sport=basketball&league=nba`],
    server: ['/api/search'], // its list of teams comes from the server: ESPN won't let a browser read it
    ready: (page, timeout) => expect(page.getByTestId('player-hit').first()).toContainText('LeBron James', { timeout }),
  },
]

test.describe('Everyday screens', () => {
  for (const screen of SCREENS) {
    test(`${screen.name}: straight from ESPN, asked once`, async ({ page }) => {
      const asked: string[] = []
      page.on('request', (request) => asked.push(request.url()))
      await screen.open(page)
      await screen.ready(page)
      await page.waitForLoadState('networkidle')

      const paths = asked.map((url) => new URL(url).pathname)
      for (const endpoint of screen.server) expect(paths, endpoint).not.toContain(endpoint)
      for (const url of screen.espn) expect(asked.filter((u) => u === url), url).toHaveLength(1)
    })

    test(`${screen.name}: there at once while the server is slow`, async ({ page }) => {
      // Every API request takes 8 seconds, like a sleeping free-tier server waking up.
      await page.route('**/api/**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 8_000))
        await route.continue().catch(() => {}) // the page may be gone by then
      })
      // A first visit: nothing saved on the device, so the screen can only have come from ESPN.
      await screen.open(page)
      await screen.ready(page, 2_000)
    })
  }
})
