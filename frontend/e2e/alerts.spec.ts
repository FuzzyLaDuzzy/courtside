import type { BrowserContext, Page } from '@playwright/test'
import { expect, FIXTURES, test, watchLayoutShift } from './fixtures'

/**
 * The bells, with Firebase's own code in the page. The server's two addresses and Google's are answered
 * here, so nothing leaves the computer and both backends run the same tests.
 */

const web = {
  apiKey: 'test',
  projectId: 'courtside-test',
  messagingSenderId: '1',
  appId: '1:1:web:1',
  vapidKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
}
const TEAM = `/team/${FIXTURES.team}`

async function answerAlerts(context: BrowserContext, { enabled = true } = {}) {
  const changes: string[] = []
  let failing = false
  await context.route('**/api/alerts', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { enabled, web: enabled ? web : null } })
    if (failing) return route.fulfill({ status: 502, json: { detail: 'Alerts are unavailable right now' } })
    const { topic, on, device } = route.request().postDataJSON()
    expect(device).toMatch(/^[\w-]{10,}$/)
    changes.push(`${on ? '+' : '-'}${topic}`)
    return route.fulfill({ status: 204 })
  })
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  let fid = ''
  await context.route('https://firebaseinstallations.googleapis.com/**', async (route) => {
    fid = route.request().postDataJSON()?.fid || fid
    await route.fulfill({ headers, json: { fid, refreshToken: 'r', authToken: { token: 't', expiresIn: '604800s' } } })
  })
  await context.route('https://fcmregistrations.googleapis.com/**', (route) =>
    route.fulfill({ headers, json: { name: `projects/courtside-test/registrations/${fid}` } }),
  )
  // The browser's own push service needs the network.
  await context.addInitScript(() => {
    PushManager.prototype.getSubscription = async () => null
    PushManager.prototype.subscribe = async () =>
      ({ endpoint: 'https://push.test/1', getKey: () => new Uint8Array(16).buffer }) as unknown as PushSubscription
  })
  return { changes, fail: (value: boolean) => (failing = value) }
}

/** The person says yes. Playwright's reduced Chromium grants it, but `Notification.permission` still says no. */
async function allowNotifications(context: BrowserContext) {
  await context.grantPermissions(['notifications'])
  await context.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'granted' }))
}

const bell = (page: Page) => page.getByTestId('alert-bell')

test.describe('Game alerts', () => {
  test.use({ serviceWorkers: 'allow' })

  test('a team’s bell survives a reload and turns off', async ({ page, context }) => {
    await allowNotifications(context)
    const { changes } = await answerAlerts(context)
    await page.goto(TEAM)
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'false')
    await bell(page).click()
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
    await page.reload()
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'true')

    await bell(page).click()
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'false')
    expect(changes).toEqual([`+team-${FIXTURES.team}`, `-team-${FIXTURES.team}`])
  })

  test('a game is covered by the bell of either team', async ({ page, context }) => {
    await allowNotifications(context)
    await answerAlerts(context)
    await page.goto(TEAM)
    await page.evaluate(() => localStorage.setItem('courtside:alerts', '{"device":"earlier-visit","topics":["team-19"]}'))
    await page.goto(`/game/${FIXTURES.liveGame}`) // ORL @ WSH
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'true')
    await bell(page).click()
    const notice = page.getByRole('dialog', { name: 'Game alerts' })
    await expect(notice).toContainText('On for every Magic game')
    await notice.getByRole('link').click()
    await expect(page).toHaveURL(/\/team\/19$/)
    await expect(notice).toHaveCount(0)
  })

  test('a game has a bell of its own until it is over', async ({ page, context }) => {
    await allowNotifications(context)
    const { changes, fail } = await answerAlerts(context)
    await page.goto(`/game/${FIXTURES.liveGame}`)
    fail(true)
    await bell(page).click()
    await expect(page.getByRole('dialog', { name: 'Game alerts' })).toContainText('Couldn’t change', { timeout: 15_000 })
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'false')
    fail(false)
    await bell(page).click()
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('dialog', { name: 'Game alerts' })).toHaveCount(0)
    expect(changes).toEqual([`+game-${FIXTURES.liveGame}`])

    await page.goto(`/game/${FIXTURES.finalGame}`)
    await expect(page.getByTestId('hero-score')).toBeVisible()
    await expect(bell(page)).toHaveCount(0)
  })

  test('nobody is asked anything before tapping, and a refusal says what to do', async ({ page, context }) => {
    const { changes } = await answerAlerts(context)
    await context.addInitScript(() => {
      const w = window as unknown as { asked: number }
      w.asked = 0
      Notification.requestPermission = async () => (w.asked++, 'denied')
    })
    const google: string[] = []
    page.on('request', (request) => void (/google|web-/.test(request.url()) && google.push(request.url())))
    await page.goto(TEAM)
    await expect(bell(page)).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0)
    expect(google).toEqual([])
    await bell(page).click()
    await expect(page.getByRole('dialog', { name: 'Game alerts' })).toContainText('allow them in your browser’s settings')
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'false')
    expect(changes).toEqual([])
  })

  test('without alerts on the server there is no bell', async ({ page, context }) => {
    await answerAlerts(context, { enabled: false })
    await page.goto(TEAM)
    await expect(page.getByTestId('star-button')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(bell(page)).toHaveCount(0)
  })

  test('the bell moves nothing on the page, and fits on it', async ({ page, context }) => {
    await answerAlerts(context)
    for (const url of [TEAM, `/game/${FIXTURES.liveGame}`]) {
      await page.goto(url)
      await expect(bell(page)).toBeVisible()
      const shifted = await watchLayoutShift(page)
      await page.reload() // the server's last answer is remembered
      await expect(bell(page)).toBeVisible()
      await page.waitForLoadState('networkidle')
      expect.soft(await shifted(), url).toBeLessThan(0.02)
      const box = (await bell(page).boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(40)
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    }
  })

  test('a pushed alert reaches the worker, which shows it only with the app closed', async ({ page, context }) => {
    await allowNotifications(context)
    await answerAlerts(context)
    await page.goto(TEAM)
    await bell(page).click()
    await expect(bell(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })

    const cdp = await context.newCDPSession(page)
    const registered = new Promise<string>((resolve) => {
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        const own = registrations.find((r) => r.scopeURL.endsWith('/firebase-cloud-messaging-push-scope'))
        if (own) resolve(own.registrationId)
      })
    })
    await cdp.send('ServiceWorker.enable')
    const registrationId = await registered
    const origin = new URL(page.url()).origin
    const push = (title: string, body: string) =>
      cdp.send('ServiceWorker.deliverPushMessage', {
        origin,
        registrationId,
        data: JSON.stringify({ notification: { title, body, tag: 'game-1' }, data: { game: '1' } }),
      })
    // The reduced Chromium has no notifications to look at: note what the worker asks it to show.
    const worker = context.serviceWorkers().find((w) => w.url().endsWith('/firebase-messaging-sw.js'))!
    await worker.evaluate(() => {
      const sw = self as unknown as { shown: string[]; registration: ServiceWorkerRegistration }
      sw.shown = []
      sw.registration.showNotification = async (title) => void sw.shown.push(title)
    })
    const shown = () => worker.evaluate(() => (self as unknown as { shown: string[] }).shown)

    await push('LAL @ BOS', 'Tip-off') // with the app on screen nothing pops up
    await page.waitForTimeout(500)
    expect(await shown()).toEqual([])
    await page.goto('about:blank')
    await push('LAL 112–108 BOS', 'Final')
    await expect.poll(shown).toEqual(['LAL 112–108 BOS'])
  })
})
