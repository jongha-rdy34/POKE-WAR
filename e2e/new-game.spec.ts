import { expect, test } from '@playwright/test'

// playtest-6 D1–D4: region cards first, start right under the starter, the first goal.
test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'poke-war:title', value: 'off' }] }] } })

test('a first visit shows the regions first, a Korean file button, play styles and a start button under the starter', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '지역 선택' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '이어하기' })).toHaveCount(0)
  await expect(page.getByText('세이브 파일 불러오기')).toBeVisible()
  expect((await page.locator('input[type=file]').boundingBox())!.width).toBeLessThanOrEqual(1) // the native "Choose File" is hidden
  await expect(page.locator('.regions-pick .choice-card').filter({ hasText: '관동' })).toContainText('주력을 빠르게 육성')
  await expect(page.locator('.regions-pick .choice-card').filter({ hasText: '호연' })).toContainText('해로로 기동하고 항구 방어')
  // The region cards start near the top (no empty continue panel above them).
  expect((await page.locator('.regions-pick').boundingBox())!.y).toBeLessThan(260)

  await page.getByRole('radio', { name: /^성도/ }).check()
  await expect(page.locator('.trainers-pick .choice-card').filter({ hasText: '실버' }).locator('.ability-cost')).toContainText('대신')
  await page.getByRole('radio', { name: /심향/ }).check()
  await page.getByRole('radio', { name: '브케인' }).check()
  await expect(page.locator('.start-summary')).toHaveText('표준 36개월 · 노말')
  await page.getByRole('radio', { name: /하드/ }).check()
  await expect(page.locator('.start-summary')).toHaveText('표준 36개월 · 하드')
  await expect(page.getByRole('spinbutton', { name: '시드' })).not.toBeVisible()
  await page.getByText('상세 옵션').click()
  await expect(page.getByRole('spinbutton', { name: '시드' })).toBeVisible()
  // Start sits right under the starter cards.
  const starters = (await page.locator('.starters-pick').boundingBox())!
  const start = (await page.getByRole('button', { name: '게임 시작' }).boundingBox())!
  expect(start.y - (starters.y + starters.height)).toBeLessThan(60)
})

test('the first goal after the walkthrough: catch one, then see what changed (playtest-6 D4)', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByText('상세 옵션').click()
  await page.getByRole('spinbutton', { name: '시드' }).fill('1')
  await page.getByRole('button', { name: '게임 시작' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '건너뛰기' }).click()
  const goal = page.getByRole('status', { name: '첫 목표' })
  await expect(goal).toContainText('한 마리 잡아 보세요')
  await page.getByRole('tab', { name: /조우/ }).click()
  await page.getByRole('button', { name: / 포획$/ }).first().click()
  await expect(goal).toContainText('잡았다! 포켓몬 2→3마리 · 도감 2→3종 · 몬스터볼 10→9개')
  await goal.getByRole('button', { name: '좋아요' }).click()
  await expect(goal).toHaveCount(0)
})
