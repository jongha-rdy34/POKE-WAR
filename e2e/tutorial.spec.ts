import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'poke-war:title', value: 'off' }] }] } })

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
  // playtest-5 I1: the resource bar is spotlit and the page does not scroll meanwhile.
  await expect.poll(async () => {
    const spot = (await page.locator('.spotlight').boundingBox())!
    const bar = (await page.locator('.resource-bar').boundingBox())!
    return Math.abs(spot.y + 6 - bar.y) < 2 && Math.abs(spot.height - 12 - bar.height) < 2
  }).toBe(true)
  await expect(page.locator('html')).toHaveCSS('overflow', 'hidden')
  for (let i = 0; i < 2; i++) await dialog.getByRole('button', { name: '다음' }).click()
  await expect(dialog.getByRole('heading', { name: '훈련' })).toBeVisible()
  await expect(dialog).toContainText('상위 6마리 포켓몬의 평균 레벨까지')
  await dialog.getByRole('button', { name: '건너뛰기' }).click()
  await expect(dialog).toHaveCount(0)
  // playtest-6 D4: one goal to do right now.
  const goal = page.getByRole('status', { name: '첫 목표' })
  await expect(goal).toContainText('한 마리 잡아 보세요')
  await goal.getByRole('button', { name: '나중에' }).click()
  await expect(goal).toHaveCount(0)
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

test('Codex #7-3: the tutorial reopened from settings gives focus back to the settings button', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('poke-war:tutorial-seen', '1'))
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  const settings = page.getByRole('button', { name: /설정/ })
  await settings.click()
  await page.getByRole('button', { name: '처음 설명 다시 보기' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(settings).toBeFocused()
  await settings.click()
  await page.getByRole('button', { name: '처음 설명 다시 보기' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '건너뛰기' }).click()
  await expect(settings).toBeFocused()
})
