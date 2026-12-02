import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function start(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 1월')
}

test('S3: autosave at month end; after a reload the game continues from the slot', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await start(page)
  await expect(page.locator('.turn-bar .save-slot')).toContainText('슬롯 1')
  await page.getByRole('button', { name: '다음 달' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 2월')
  await page.reload()
  const slot = page.locator('.save-slots li').filter({ hasText: '슬롯 1' })
  await expect(slot).toContainText('1년 차 2월')
  await slot.getByRole('button', { name: '이어하기' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 2월')
  await expect(page.locator('.turn-bar .save-slot')).toContainText('슬롯 1')
  expect(errors).toEqual([])
})

test('S3: export a save file and import it back; a broken file is explained in Korean', async ({ page }, info) => {
  await start(page)
  await page.getByRole('button', { name: '다음 달' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 2월')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '세이브 내보내기' }).click()])
  expect(download.suggestedFilename()).toBe('poke-war-kanto-y1m2.json')
  const file = info.outputPath('save.json')
  await download.saveAs(file)
  const json = await readFile(file, 'utf8')

  await page.getByRole('button', { name: '새 게임' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await expect(page.locator('.turn-bar')).toContainText('1년 차 2월')

  await page.getByRole('button', { name: '새 게임' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('not a save') })
  await expect(page.locator('.save-warning')).toContainText('불러오기 실패')
  await expect(page.locator('.save-warning')).toContainText('JSON 형식이 아님')
})
