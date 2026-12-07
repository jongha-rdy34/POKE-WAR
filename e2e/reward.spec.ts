import { expect, test } from '@playwright/test'

// Phase 15 T1: the Chosen One stage asks the player to pick; focus starts on the first option.
test('a pending reward opens a choice; picking one adds the pokemon', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/phase15-lucas-reward.json')
  const dialog = page.getByRole('dialog', { name: /선택 받은 자/ })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^1번 보상: 히스이 블레이범 Lv36/ })).toBeFocused()
  await dialog.getByRole('button', { name: /^2번 보상: 히스이 모크나이퍼 Lv36/ }).click()
  // The highlight of what was received follows.
  await expect(page.getByRole('dialog')).toContainText('받은 보상: 히스이 모크나이퍼')
  await page.getByRole('dialog').getByRole('button', { name: /확인/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  await expect(page.locator('.mon-cards').getByText('히스이 모크나이퍼')).toBeVisible()
  expect(errors).toEqual([])
})
