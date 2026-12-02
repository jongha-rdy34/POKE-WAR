import { expect, test } from '@playwright/test'

test('map: keyboard node selection, gym card, squad move from the node card (M1–M3, M8)', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('radio', { name: /^성도/ }).check()
  await page.getByRole('radio', { name: /심향/ }).check()
  await page.getByRole('radio', { name: '브케인' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()

  // The start node's card is open by default; the overlay shows tension and stability.
  await expect(page.locator('.node-card h3')).toContainText('연두마을')
  await expect(page.locator('.map-overlay')).toContainText('세계 긴장도')

  // Keyboard: focus a node and press Enter.
  const violet = page.getByRole('button', { name: /^도라지시티/ })
  await violet.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.node-card h3')).toContainText('도라지시티')
  // Gym card with the leader, sprites and why the challenge is not possible yet.
  const gym = page.getByRole('article', { name: /도라지시티 체육관/ })
  await expect(gym).toContainText('관장')
  await expect(gym.locator('.sprite img').first()).toBeVisible()
  await expect(gym).toContainText('부대가 이 거점에 있어야 도전할 수 있습니다')

  // Squad 1 at New Bark: Cherrygrove is a move target; move there from its card.
  await page.getByRole('group', { name: '내 부대 선택' }).getByRole('button', { name: /1부대/ }).click()
  await page.getByRole('button', { name: /^무궁시티.*이동 가능/ }).click()
  await page.getByRole('button', { name: '→ 1부대 이동' }).click()
  await expect(page.getByRole('group', { name: '내 부대 선택' }).getByRole('button', { name: /1부대/ })).toContainText('무궁시티')
  expect(errors).toEqual([])
})
