import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// playtest-7 C4: several rare candies in one go, with a preview of the result level.
test('C4: rare candy picker uses N candies at once', async ({ page }) => {
  await page.goto('/')
  // The playtest-7 save (Kanto, 6 rare candies) ended in defeat; reopen it so commands are allowed.
  const save = JSON.parse(await readFile('docs/bugs/playtest7-kanto-y3m7.json', 'utf8')) as { status: string; result: unknown; factions: { id: string; defeated: boolean }[] }
  save.status = 'playing'
  save.result = null
  for (const f of save.factions) f.defeated = false
  await page.locator('input[type=file]').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(save)) })
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  // Sorted by level: the last card has room for several levels (the first, a Lv99, is capped at 1).
  const card = page.locator('.mon-cards > li').last()
  const level = Number((await card.locator('.mon-head').getByText(/^Lv\d+$/).textContent())!.replace('Lv', ''))
  await card.getByRole('button', { name: /이상한사탕 사용$/ }).click()
  const picker = card.getByRole('group', { name: /이상한사탕 개수/ })
  await picker.getByRole('button', { name: '하나 늘리기' }).click()
  await picker.getByRole('button', { name: '하나 늘리기' }).click()
  await expect(picker.locator('.candy-preview')).toContainText(`Lv${level} → Lv${level + 3}`)
  await picker.getByRole('button', { name: '3개 사용' }).click()
  await expect(picker).toHaveCount(0)
  await expect(page.locator('.mon-cards').getByText(`Lv${level + 3}`).first()).toBeVisible()
})

// Codex #10 I4: the picker keeps keyboard focus — into the count on open, back to the card's button
// after use or cancel, and Esc closes it.
test('rare candy picker keeps keyboard focus and closes with Esc', async ({ page }) => {
  await page.goto('/')
  const save = JSON.parse(await readFile('docs/bugs/playtest7-kanto-y3m7.json', 'utf8')) as { status: string; result: unknown; factions: { id: string; defeated: boolean }[] }
  save.status = 'playing'
  save.result = null
  for (const f of save.factions) f.defeated = false
  await page.locator('input[type=file]').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(save)) })
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  // Pin the card by its pokemon id: using candies re-sorts the list by level.
  const id = await page.locator('.mon-cards > li').last().getAttribute('data-mon')
  const card = page.locator(`.mon-cards > li[data-mon="${id}"]`)
  const open = card.getByRole('button', { name: /이상한사탕 사용$/ })
  await open.focus()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('spinbutton', { name: '사용할 개수' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card.getByRole('group', { name: /이상한사탕 개수/ })).toHaveCount(0)
  await expect(open).toBeFocused()
  await page.keyboard.press('Enter')
  await card.getByRole('button', { name: /개 사용$/ }).focus()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('button', { name: /이상한사탕 사용$/ })).toBeFocused()
})
