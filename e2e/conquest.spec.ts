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
  await expect(page.locator('.army-zones').getByRole('region', { name: /^\d부대$/ })).toHaveCount(1)
  await expect(page.getByRole('group', { name: '내 부대 선택' }).getByRole('button', { name: /1부대/ })).toContainText('1마리')

  // playtest-2 A: a pokemon can be moved by its card's list (the keyboard path of drag and drop).
  const benched = page.locator('.mon-cards select').filter({ has: page.locator('option:checked', { hasText: '대기' }) }).first()
  await benched.selectOption({ label: '1부대' })
  await expect(page.getByRole('group', { name: '내 부대 선택' }).getByRole('button', { name: /1부대/ })).toContainText('2마리')
  expect(errors).toEqual([])
})
