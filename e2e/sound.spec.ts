import { expect, test } from '@playwright/test'

// playtest-7 C5: music and effects each have on/off and a volume, kept after a reload.
test('C5: sound settings persist', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '⚙️ 설정' }).click()
  const panel = page.getByRole('group', { name: '설정' })
  await panel.getByRole('checkbox', { name: '배경 음악' }).uncheck()
  await expect(panel.getByRole('slider', { name: '배경 음악 음량' })).toBeDisabled()
  await panel.getByRole('slider', { name: /효과음.* 음량/ }).fill('30')
  await page.reload()
  await page.getByRole('button', { name: '⚙️ 설정' }).click()
  await expect(panel.getByRole('checkbox', { name: '배경 음악' })).not.toBeChecked()
  await expect(panel.getByRole('slider', { name: /효과음.* 음량/ })).toHaveValue('30')
})
