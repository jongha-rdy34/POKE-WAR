import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })

test('first game shows the walkthrough once; settings bring it back and switch the theme (playtest-4 U1, U4)', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: '지도' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '다음' })).toBeFocused()
  await dialog.getByRole('button', { name: '다음' }).click()
  await expect(dialog.getByRole('heading', { name: '자원' })).toBeVisible()
  await dialog.getByRole('button', { name: '건너뛰기' }).click()
  await expect(dialog).toHaveCount(0)
  // Seen: not again after a reload (continue the autosave).
  await page.reload()
  await page.getByRole('button', { name: '이어하기' }).first().click()
  await expect(page.locator('.turn-bar')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Settings: tutorial again; theme dark is applied and remembered.
  await page.getByRole('button', { name: /설정/ }).click()
  await page.getByRole('radio', { name: '다크' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: '처음 설명 다시 보기' }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: '지도' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
