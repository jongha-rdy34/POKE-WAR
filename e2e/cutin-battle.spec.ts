import { expect, test } from '@playwright/test'

// phase 12 L2: a cut-in stops the battle clock, then the battle plays on to the end.
test('a super legend move shows its cut-in during the battle and the replay still finishes', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/?debug=battle&cutin=1')
  await page.getByRole('button', { name: '4x' }).waitFor()
  const cut = page.locator('.cutin')
  await expect(cut).toBeVisible({ timeout: 30_000 })
  // While the cut-in is on, the battle clock does not move.
  const t1 = await page.locator('.battle-time').textContent()
  await page.waitForTimeout(400)
  if (await cut.count()) expect(await page.locator('.battle-time').textContent()).toBe(t1)
  await page.getByRole('button', { name: '4x' }).click()
  // At 4× only toasts, and the replay reaches its end.
  await expect(page.getByTestId('battle-finished')).toBeVisible({ timeout: 90_000 })
})
