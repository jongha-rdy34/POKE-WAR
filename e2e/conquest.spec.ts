import { expect, test } from '@playwright/test'

test('squads: form one, see it on the map and in the news; mock battles are hidden without ?dev=1', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 1월')
  await expect(page.getByRole('button', { name: '모의 전투' })).toHaveCount(0)
  await expect(page.locator('.resources')).toContainText('도감 2종')

  await page.getByRole('button', { name: '새 부대 편성' }).click()
  await page.getByRole('checkbox', { name: /파이리/ }).check()
  await page.getByRole('button', { name: '저장' }).click()
  await expect(page.locator('.squads > li')).toHaveCount(1)
  await expect(page.locator('.tag.squad.mine')).toContainText('1마리')
  await expect(page.locator('.news')).toContainText('부대 편성')

  // Before the elite four, a neighbouring region cannot be invaded: the reason is shown in Korean.
  const invadeButtons = page.getByRole('button', { name: /침공$/ })
  if (await invadeButtons.count()) await expect(page.locator('.squads .blocker').first()).toContainText(/사천왕|행동/)
  expect(errors).toEqual([])
})
