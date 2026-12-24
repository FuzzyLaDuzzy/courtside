import type { Page } from '@playwright/test'
import { expect, FIXTURES, test } from './fixtures'

// The screens read ESPN themselves, so none of them waits for a sleeping server; it's there for when they can't.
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
const STANDINGS = `${WEB}/v2/sports/basketball/nba/standings`
const month = (value: string) => `${SITE}/scoreboard?dates=${value}&limit=1000`
// Last season, October to June, for the accuracy replay.
const LAST_SEASON = ['202510', '202511', '202512', '202601', '202602', '202603', '202604', '202605', '202606'].map(month)

interface Screen {
  name: string
  open: (page: Page) => Promise<unknown>
  /** What the screen asks ESPN, each exactly once. */
  espn: string[]
  /** The server endpoints that can fill it too: asked only when ESPN fails (other server requests may be made). */
  server: string[]
  ready: (page: Page, timeout?: number) => Promise<void>
  /** How long it may take on a first visit (default 2 s): whole seasons take longer to download and read. */
  within?: number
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
  {
    name: 'the playoff odds',
    open: (page) => page.goto('/standings/odds'),
    espn: [month('202611'), `${STANDINGS}?level=3`],
    server: ['/api/sim/season'],
    ready: (page, timeout = 30_000) => expect(page.getByTestId('odds-east').getByTestId('odds-row')).toHaveCount(15, { timeout }),
    within: 20_000,
  },
  {
    name: 'the model check',
    open: (page) => page.goto('/standings/accuracy'),
    espn: [...LAST_SEASON, `${STANDINGS}?season=2025`],
    server: ['/api/sim/backtest'],
    ready: (page, timeout = 60_000) => expect(page.getByTestId('checkpoint-row')).toHaveCount(30, { timeout }),
    within: 30_000,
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
      const within = screen.within ?? 2_000
      // Every API request takes at least 8 seconds, like a sleeping free-tier server waking up, and
      // always longer than the screen may take, so the server can't be what filled it.
      await page.route('**/api/**', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, Math.max(8_000, within + 6_000)))
        await route.continue().catch(() => {}) // the page may be gone by then
      })
      // A first visit: nothing saved on the device, so the screen can only have come from ESPN.
      await screen.open(page)
      await screen.ready(page, within)
    })

    test(`${screen.name}: from the server when ESPN cannot be reached`, async ({ page }) => {
      await page.route(/^https:\/\/(site|site\.web|sports\.core)\.api\.espn\.com\//, (route) => route.abort())
      const answered: string[] = []
      page.on('response', (response) => {
        if (response.ok()) answered.push(new URL(response.url()).pathname)
      })
      await screen.open(page)
      await screen.ready(page, screen.within ?? 10_000)
      await expect.poll(() => answered).toEqual(expect.arrayContaining(screen.server))
    })
  }

  /** The URLs of whole months of games asked while `run` runs. */
  async function monthsAsked(page: Page, run: () => Promise<unknown>) {
    const asked: string[] = []
    const listen = (request: { url: () => string }) => {
      if (request.url().includes('/scoreboard?dates=') && request.url().endsWith('&limit=1000')) asked.push(request.url())
    }
    page.on('request', listen)
    await run()
    await page.waitForLoadState('networkidle')
    page.off('request', listen)
    return asked
  }

  test('the odds opened again: only months that can still change are downloaded', async ({ page }) => {
    const odds = SCREENS.find((s) => s.name === 'the playoff odds')!
    const first = await monthsAsked(page, async () => {
      await odds.open(page)
      await odds.ready(page)
    })
    const again = await monthsAsked(page, async () => {
      await page.reload()
      await odds.ready(page)
    })
    expect(first).toContain(month('202610'))
    expect(again.length).toBeLessThan(first.length)
    expect(again).not.toContain(month('202610')) // finished: kept on the device for good
  })

  test("the team page downloads everyone's numbers only when they are asked for", async ({ page }) => {
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.goto(`/team/${FIXTURES.team}`)
    await expect(page.getByRole('heading', { name: 'Knicks' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    const leagueStats = () => asked.filter((url) => url.includes('/statistics/byathlete'))
    expect(leagueStats()).toEqual([]) // the whole league, about 225 KB compressed

    const list = (name: string) => page.getByRole('radio', { name }).click()
    await list('Stats')
    await expect(page.locator('#player-stats').getByRole('link', { name: /Brunson/ }).first()).toBeVisible()
    await list('Roster')
    await list('Stats')
    await page.waitForLoadState('networkidle')
    expect(leagueStats()).toHaveLength(1)
  })

  test('the model check opened again: nothing is downloaded', async ({ page }) => {
    const check = SCREENS.find((s) => s.name === 'the model check')!
    await check.open(page)
    await check.ready(page)
    await page.waitForLoadState('networkidle')
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.reload()
    await check.ready(page)
    await page.waitForLoadState('networkidle')
    expect(asked.filter((url) => url.includes('/scoreboard?dates='))).toEqual([])
    expect(asked.filter((url) => url.includes('/api/sim/backtest'))).toEqual([])
  })
})
