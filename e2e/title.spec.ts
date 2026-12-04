import { expect, test } from '@playwright/test'

// playtest-5 T1–T4: title → big region cards → trainer cards → trainer on the left, setup on the right.
test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'poke-war:tutorial-seen', value: '1' }] }] } })

test('title, region cards with legends, trainer cards, then the setup next to the chosen trainer', async ({ page }) => {
  await page.goto('/')
  const title = page.getByRole('button', { name: /POKÉ WAR/ })
  await expect(title).toBeFocused()
  await expect(page.locator('main.app')).toHaveAttribute('inert', '')
  await page.keyboard.press('Enter')
  await expect(title).toHaveCount(0)
  await expect(page.locator('main.app')).not.toHaveAttribute('inert', '')

  const johto = page.locator('.regions-pick .choice-card').filter({ hasText: '성도' })
  await expect(johto.locator('.legend-sprite')).toHaveCount(2)
  await expect(page.locator('.regions-pick .choice-card').filter({ hasText: '호연' }).locator('.legend-sprite')).toHaveCount(3)
  await page.getByRole('radio', { name: /^관동/ }).check()
  await expect(page.locator('.trainers-pick .choice-card').first()).toContainText(':')
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  const picked = page.locator('.picked-trainer')
  await expect(picked).toContainText('레드')
  await expect(page.locator('.trainers-pick .choice-card:visible')).toHaveCount(1)
  const start = page.getByRole('radio', { name: '파이리' })
  await expect(start).toBeVisible()
  // After the slide: the trainer is the left column, the options start to its right.
  await expect.poll(async () => {
    const l = (await picked.boundingBox())!
    return (await page.locator('.setup-options').boundingBox())!.x >= l.x + l.width - 1
  }).toBe(true)
  await start.check()
  await expect(page.getByRole('group', { name: '난이도' })).toBeVisible()
  // Back to the trainer cards.
  await picked.getByRole('button', { name: '트레이너 다시 고르기' }).click()
  await expect(page.locator('.trainers-pick .choice-card:visible')).toHaveCount(await page.locator('.trainers-pick .choice-card').count())
})

test('a click also leaves the title; it can be turned off in Settings', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /POKÉ WAR/ }).click()
  await page.getByRole('button', { name: /설정/ }).click()
  await page.getByRole('checkbox', { name: '시작할 때 타이틀 화면' }).uncheck()
  await page.reload()
  await expect(page.getByRole('radio', { name: /^관동/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /POKÉ WAR/ })).toHaveCount(0)
})

test('Codex #8-5: a region card falls back to still sprites when the animated GIFs do not load', async ({ page }) => {
  await page.route('**/assets/legends/*.gif', r => r.abort())
  await page.goto('/')
  await page.getByRole('button', { name: /POKÉ WAR/ }).click()
  const hoenn = page.locator('.regions-pick .choice-card').filter({ hasText: '호연' })
  await expect(hoenn.locator('.legend-sprite.still')).toHaveCount(3)
})
