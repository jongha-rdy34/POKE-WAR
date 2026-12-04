import { expect, test, type Page } from '@playwright/test'

// phase 12 L1: cut-in timings (1× 1.0 s, 2× 0.5 s, 4× toast only), pause/resume, reduced version.
const seconds = async (page: Page) => {
  const out = page.getByRole('status', { name: '마지막 재생 시간' }).or(page.locator('output'))
  await expect(out).toHaveText(/초$/, { timeout: 5000 })
  return Number((await out.textContent())!.replace('초', ''))
}
const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name })

test('cut-in lasts 1.0 s at 1×, 0.5 s at 2×, and is only a toast at 4×', async ({ page }) => {
  await page.goto('/?debug=cutin')
  await row(page, '뮤츠').getByRole('button', { name: '1배속' }).click()
  await expect(page.getByRole('status', { name: '뮤츠의 사이코브레이크' })).toBeVisible()
  expect(await seconds(page)).toBeGreaterThanOrEqual(0.95)
  expect(await seconds(page)).toBeLessThan(1.3)
  await row(page, '그란돈').getByRole('button', { name: '2배속' }).click()
  await expect(page.locator('output')).toHaveText('-')
  const two = await seconds(page)
  expect(two).toBeGreaterThanOrEqual(0.45)
  expect(two).toBeLessThan(0.8)
  await row(page, '레쿠쟈').getByRole('button', { name: '4배속' }).click()
  await expect(page.locator('.cutin-toast')).toContainText('화룡점정')
  await expect(page.locator('.cutin')).toHaveCount(0)
  expect(await seconds(page)).toBeLessThan(0.6)
})

test('pausing holds the cut-in and it resumes where it stopped; reduced is a short fade', async ({ page }) => {
  await page.goto('/?debug=cutin')
  await row(page, '기라티나').getByRole('button', { name: '1배속' }).click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '일시정지' }).click()
  await page.waitForTimeout(1200)
  await expect(page.locator('.cutin')).toHaveCount(1)
  await page.getByRole('button', { name: '재개' }).click()
  const t = await seconds(page)
  expect(t).toBeGreaterThanOrEqual(0.95)
  expect(t).toBeLessThan(1.4)
  await page.getByRole('checkbox', { name: '강한 연출 줄이기' }).check()
  await row(page, '루기아').getByRole('button', { name: '1배속' }).click()
  const r = await seconds(page)
  expect(r).toBeGreaterThanOrEqual(0.35)
  expect(r).toBeLessThan(0.7)
})
