import { espnStandIn, expect, FIXTURES, test } from './fixtures'

// The recorded Knicks season: 14 games from mid-November to mid-December 2026.

test.describe('Team schedule', () => {
  test('from the team page to the whole season, opening at the next game', async ({ page, baseURL }) => {
    // Play the last November game, so the next game is in December, below November's results.
    // The schedule comes from ESPN: rewrite its season schedule (the playoff one, ?seasontype=3, is left alone).
    await page.route(new RegExp(`/teams/${FIXTURES.team}/schedule$`), async (route) => {
      const response = await route.fetch({ url: espnStandIn(route.request().url(), baseURL) })
      const json = await response.json()
      const competition = json.events.find((e: { id: string }) => e.id === '401910056').competitions[0]
      Object.assign(competition.status.type, { state: 'post', completed: true, name: 'STATUS_FINAL' })
      for (const competitor of competition.competitors) {
        const score = competitor.homeAway === 'home' ? 110 : 101 // NY at home, ATL away
        competitor.score = { value: score, displayValue: String(score) }
      }
      await route.fulfill({ status: response.status(), json, headers: { 'access-control-allow-origin': '*' } })
    })
    await page.goto(`/team/${FIXTURES.team}`)
    await page.getByRole('link', { name: 'Full schedule' }).click()
    await expect(page).toHaveURL(new RegExp(`/team/${FIXTURES.team}/schedule$`))
    await expect(page.getByRole('heading', { name: 'November 2026' })).toBeAttached()
    await expect(page.getByTestId('team-game')).toHaveCount(14)
    const december = page.getByRole('heading', { name: 'December 2026' })
    await expect(december).toBeInViewport()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)

    // Somewhere else on the page, into a game and back: the page stays where it was left.
    // (Once the page has finished animating in: until then the browser's transition layer takes taps.)
    await expect(page.locator('#main')).not.toHaveClass(/is-changing/)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByTestId('team-game').first().click()
    await expect(page).toHaveURL(/\/game\/\d+$/)
    await page.goBack()
    await expect(page.getByTestId('team-game')).toHaveCount(14)
    await page.waitForTimeout(500) // time for a wrong jump to happen
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('add to calendar: subscribe in Apple or Google calendar, or download the feed', async ({ page }) => {
    await page.goto(`/team/${FIXTURES.team}/schedule`)
    await page.getByText('Add to calendar').click()
    const feed = `/api/teams/${FIXTURES.team}/calendar.ics`
    await expect(page.getByRole('link', { name: 'Apple Calendar' })).toHaveAttribute('href', new RegExp(`^webcal://.+${feed}$`))
    await expect(page.getByRole('link', { name: 'Google Calendar' })).toHaveAttribute('href', /cid=webcal/)
    const file = await page.getByRole('link', { name: 'Download file' }).getAttribute('href')
    const response = await page.request.get(file!)
    expect(response.status()).toBe(200)
    expect((await response.text()).match(/BEGIN:VEVENT/g)).toHaveLength(14)
  })
})
