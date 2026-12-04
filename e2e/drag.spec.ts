import { expect, test } from '@playwright/test'

test('B1: dragging a pokemon card onto a squad zone moves it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  // Sprites load from the network: let the layout settle so the drag starts where the chip is.
  await page.waitForLoadState('networkidle')
  const bench = page.getByRole('region', { name: '대기' })
  const squad = page.locator('.army-zones').getByRole('region', { name: '1부대' })
  const before = await squad.locator('.army-chip').count()
  await bench.locator('.army-chip').first().dragTo(squad)
  await expect(squad.locator('.army-chip')).toHaveCount(before + 1)
  // Card (not chip) drag back to the bench.
  const card = page.locator('.mon-cards > li').first()
  await card.dragTo(bench)
  await expect(page.locator('.army-toast')).toHaveCount(0)
  // Dropping onto a squad member also moves the pokemon into that squad.
  const member = squad.locator('.army-chip').first()
  await bench.locator('.army-chip').first().dragTo(member)
  await expect(bench.locator('.army-chip')).toHaveCount(0)
  // A refused drop (no training ground yet) explains itself in a toast that stays in view.
  await squad.locator('.army-chip').first().dragTo(page.getByRole('region', { name: '훈련 슬롯' }))
  await expect(page.locator('.army-toast')).toContainText('훈련장')
  await expect(page.locator('.army-toast')).toBeInViewport()
})
