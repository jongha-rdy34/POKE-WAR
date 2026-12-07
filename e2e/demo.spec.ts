import { expect, test } from '@playwright/test'

test('new game → month → mock battle replay → result → map', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))

  await page.goto('/?dev=1')
  await expect(page.getByRole('note')).toContainText('비공식·비영리 팬게임')

  // New game: Kanto, Red/Leaf, Charmander, 24 months.
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('radio', { name: '짧은 판 (24개월)' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 1월')

  // One month passes.
  await page.getByRole('button', { name: '다음 달' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 2월')

  // Mock battle with the default formation.
  // playtest-8 S1: the music starts on the pre-battle screen (a mock battle is wild music of the home region).
  const music = page.waitForRequest(r => r.url().endsWith('/assets/audio/bgm/hgss-kanto-trainer.mp3'))
  await page.getByRole('button', { name: '모의 전투' }).click()
  await expect(page.getByRole('heading', { name: '모의 전투 준비' })).toBeVisible()
  await music
  await page.getByRole('radio', { name: '방어적' }).check()
  await page.getByRole('button', { name: '전투 시작' }).click()

  // Replay renders on a canvas; speed up, then skip.
  await expect(page.locator('[data-testid=battle-canvas] canvas')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: '4x' }).click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: '건너뛰기' }).click()

  // Result summary, then back to the map.
  await expect(page.getByTestId('battle-result')).toBeVisible()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(/승리|패배/)
  await page.getByRole('button', { name: '지도로' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 2월')

  expect(errors).toEqual([])
})
