import { expect, FIXTURES, test } from './fixtures'

test.describe('Favorites', () => {
  test('starts empty with a way to find teams', async ({ page }) => {
    await page.goto('/favorites')
    await expect(page.getByRole('heading', { name: 'Nothing starred yet' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Find teams and players' })).toBeVisible()
  })

  test('following a team lists it, pins its games on Home, and survives a reload', async ({ page }) => {
    await page.goto(`/team/${FIXTURES.team}`)
    const follow = page.getByRole('button', { name: 'Add New York Knicks to favorites' })
    await follow.click()
    await expect(page.getByRole('button', { name: 'Remove New York Knicks from favorites' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await page.goto('/favorites')
    await expect(page.getByTestId('favorite-teams')).toContainText('New York Knicks')

    // The Knicks played on the fixture's final day: their game comes first, starred.
    await page.goto(`/?d=${FIXTURES.finalDay}`)
    const first = page.getByTestId('game-card').first()
    await expect(first).toContainText('Knicks')
    await expect(first.getByTestId('favorite-marker')).toBeVisible()

    await page.reload()
    await expect(page.getByTestId('game-card').first().getByTestId('favorite-marker')).toBeVisible()
  })

  test('following a player, then removing with undo', async ({ page }) => {
    await page.goto(`/player/${FIXTURES.player}`)
    await page.getByRole('button', { name: 'Add Jalen Brunson to favorites' }).click()
    await page.goto('/favorites')
    const players = page.getByTestId('favorite-players')
    await expect(players).toContainText('Jalen Brunson')

    await players.getByRole('button', { name: 'Remove Jalen Brunson from favorites' }).click()
    await expect(page.getByRole('heading', { name: 'Nothing starred yet' })).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByTestId('favorite-players')).toContainText('Jalen Brunson')
  })
})
