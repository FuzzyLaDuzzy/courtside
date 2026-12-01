import { expect, FIXTURES, test } from './fixtures'

test.describe('Shot chart', () => {
  test('every field-goal attempt on the court, by quarter and player, with the play on tap', async ({ page, isPhone }) => {
    await page.goto(`/game/${FIXTURES.finalGame}`)
    const chart = page.getByTestId('shot-chart')
    await chart.scrollIntoViewIfNeeded()
    const courts = chart.getByTestId('shot-court')

    // MIA (away) 39 of 90, NY (home) 37 of 79: the same as the box score.
    if (isPhone) {
      await expect(courts).toHaveCount(1)
      await expect(courts.getByTestId('shot-total')).toContainText('39/90')
      await chart.getByRole('radio', { name: 'NY' }).click()
      await expect(courts.getByTestId('shot-total')).toContainText('37/79')
    } else {
      await expect(courts).toHaveCount(2)
      await expect(courts.nth(0).getByTestId('shot-total')).toContainText('39/90')
      await expect(courts.nth(1).getByTestId('shot-total')).toContainText('37/79')
    }
    const court = courts.last()
    await expect(court.getByTestId('shot-make')).toHaveCount(37)
    await expect(court.getByTestId('shot-miss')).toHaveCount(42)

    // Tap a shot: who took it, from where, when.
    await court.getByTestId('shot-make').first().click({ force: true })
    await expect(court.getByTestId('shot-tip')).toContainText(/Made [23] · \d+ ft · Q\d/)

    // One quarter, then one player.
    await chart.getByRole('radio', { name: 'Q1' }).click()
    const quarter = Number((await court.getByTestId('shot-total').textContent())!.split('/')[1]!.split(' ')[0])
    expect(quarter).toBeGreaterThan(5)
    expect(quarter).toBeLessThan(79)
    await chart.getByRole('radio', { name: 'All' }).click()
    await court.getByTestId('shot-player').selectOption({ index: 1 }) // the most attempts
    const attempts = Number((await court.getByTestId('shot-player').locator('option:checked').textContent())!.match(/\((\d+)\)/)![1])
    await expect(court.getByTestId('shot-total')).toContainText(`/${attempts} `)

    await expect(court.getByTestId('shot-zones')).toContainText('At the rim')
  })
})
