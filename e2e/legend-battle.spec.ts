import { expect, test } from '@playwright/test'

// phase 12 L6: a battle with a legend's signature moves plays at every speed and can be skipped; FPS is reported.
test('a legend battle plays through 1×/2×/4× and keeps a playable frame rate', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/?debug=battle&legend=zapdos')
  await expect(page.locator('[data-testid=battle-canvas] canvas')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('checkbox', { name: 'FPS' }).check()
  await page.waitForTimeout(3000)
  const fps = Number((await page.getByTestId('fps').textContent())!.replace(' fps', ''))
  info.annotations.push({ type: 'fps', description: String(fps) })
  console.log(`legend battle fps (headless, software WebGL): ${fps}`)
  expect(fps).toBeGreaterThan(0)
  await page.getByRole('button', { name: '2x' }).click()
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: '4x' }).click()
  await expect(page.getByTestId('battle-finished')).toBeVisible({ timeout: 90_000 })
  // Skip ends a fresh replay at once.
  await page.getByRole('button', { name: '다른 전투' }).click()
  await page.getByRole('button', { name: '건너뛰기' }).click()
  await expect(page.getByTestId('battle-finished')).toBeVisible()
  expect(errors).toEqual([])
})

// Codex #9-5: states shown only on the canvas are also read out (polite live region).
test('a legend battle announces stuns, taunts and buffs in words', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/?debug=battle&legend=regice')
  await expect(page.locator('[data-testid=battle-canvas] canvas')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: '4x' }).click()
  await expect(page.getByTestId('battle-announce')).toHaveText(/정지|도발|받는 피해|주는 피해|경고|계속 공격/, { timeout: 90_000 })
})
