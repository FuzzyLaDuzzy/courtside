import type { Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

// The screens read ESPN themselves, so none of them waits for a sleeping server.
// (Scores are in home.spec.ts and the game page in details.spec.ts.)

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
const WEB = 'https://site.web.api.espn.com/apis'
const ATHLETE = `${WEB}/common/v3/sports/basketball/nba/athletes/${FIXTURES.player}`
const TEAM = `${SITE}/teams/${FIXTURES.team}`
const TEAM_REQUESTS = [`${TEAM}/`, `${TEAM}/roster`, `${TEAM}/schedule`, `${TEAM}/schedule?seasontype=3`]
const CORE = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'
// The team list (search and the matchup's pickers read it), at an address only the app asks for.
const TEAMS = `${SITE}/teams?cors=1`
const STATISTICS = `${WEB}/common/v3/sports/basketball/nba/statistics`
const BYATHLETE = `${STATISTICS}/byathlete?limit=1000&seasontype=2`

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
    espn: [`${WEB}/common/v3/search?query=leb&limit=12&mode=prefix&type=player&sport=basketball&league=nba`, TEAMS],
    server: ['/api/search', '/api/teams'],
    ready: (page, timeout) => expect(page.getByTestId('player-hit').first()).toContainText('LeBron James', { timeout }),
  },
  {
    name: "a player's career",
    open: (page) => page.goto(`/player/${FIXTURES.player}`),
    espn: [`${ATHLETE}/stats?seasontype=2`, `${ATHLETE}/stats?seasontype=3`],
    server: [`/api/players/${FIXTURES.player}/seasons`],
    ready: (page, timeout) => expect(page.getByTestId('career').getByTestId('career-row')).toHaveCount(9, { timeout }),
  },
  {
    name: 'a past season',
    open: (page) => page.goto(`/team/${FIXTURES.team}?season=2026`),
    espn: [`${BYATHLETE}&season=2026`, `${CORE}/seasons/2026/types/2/teams/${FIXTURES.team}/record`],
    server: [`/api/teams/${FIXTURES.team}/seasons/2026`],
    ready: (page, timeout) => expect(page.getByTestId('season-note')).toContainText('53-29', { timeout }),
  },
  {
    // Its team pickers read the team list too, so that one isn't "asked once".
    name: 'the matchup',
    open: (page) => page.goto('/matchup?away=14&home=18'),
    espn: [`${STATISTICS}/byteam?limit=50&seasontype=2`, BYATHLETE],
    server: ['/api/sim/matchup'],
    ready: (page, timeout) => expect(page.getByTestId('sim-scoreboard')).toContainText('MIA', { timeout }),
  },
  {
    name: 'the game ratings on Scores',
    open: (page) => page.goto(`/?d=${FIXTURES.finalDay}`),
    espn: [`${SITE}/summary?event=${FIXTURES.finalGame}`],
    server: ['/api/ratings'],
    ready: (page, timeout) =>
      expect(page.getByTestId('game-card').filter({ hasText: 'Knicks' }).getByTestId('game-flair')).toContainText('Instant classic', { timeout }),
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
