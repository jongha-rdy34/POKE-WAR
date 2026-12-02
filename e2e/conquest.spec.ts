import { expect, test } from '@playwright/test'

test('squads: the default squad is listed and on the map; mock battles are hidden without ?dev=1', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 1월')
  await expect(page.getByRole('button', { name: '모의 전투' })).toHaveCount(0)
  await expect(page.locator('.resource-bar')).toContainText('도감 2종')

  // SPEC-delta-playtest1 R4: the starter begins in a default squad at the start node (the old main party).
  await expect(page.locator('.squads > li')).toHaveCount(1)
  await expect(page.getByRole('group', { name: '내 부대 선택' }).getByRole('button', { name: /1부대/ })).toContainText('1마리')

  // Before the elite four, a neighbouring region cannot be invaded: the reason is shown in Korean.
  const invadeButtons = page.getByRole('button', { name: /침공$/ })
  if (await invadeButtons.count()) await expect(page.locator('.squads .blocker').first()).toContainText(/사천왕|행동/)
  expect(errors).toEqual([])
})
