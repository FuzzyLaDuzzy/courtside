import { expect, test } from './fixtures'

test.describe('Installable PWA', () => {
  test.use({ serviceWorkers: 'allow' })

  test('has a valid web app manifest', async ({ page, request }) => {
    await page.goto('/')
    const href = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(href).toBeTruthy()
    const manifest = await (await request.get(href!)).json()
    expect(manifest).toMatchObject({ name: 'Courtside', display: 'standalone', start_url: '/' })
    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(true)
  })

  test('pages already visited keep working offline', async ({ page, context }) => {
    await page.goto('/')
    // Wait for the service worker, then load again so data goes through it.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await page.goto('/standings')
    await expect(page.getByTestId('standings-east')).toBeVisible()

    await context.setOffline(true)

    await page.goto('/')
    await expect(page.getByTestId('offline-banner')).toBeVisible()
    await expect(page.getByTestId('game-card').first()).toBeVisible()
    await page.goto('/standings')
    await expect(page.getByTestId('standings-east').locator('tbody tr')).toHaveCount(15)

    await context.setOffline(false)
  })
})
