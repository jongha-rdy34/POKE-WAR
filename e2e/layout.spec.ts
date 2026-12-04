import { expect, test, type Page } from '@playwright/test'

async function newGame(page: Page) {
  await page.goto('/?dev=1')
  await page.getByRole('radio', { name: /^관동/ }).check()
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check()
  await page.getByRole('radio', { name: '파이리' }).check()
  await page.getByRole('button', { name: '게임 시작' }).click()
  await expect(page.locator('.turn-bar')).toContainText('1년 차 1월')
}

// Review I1: the playback controls must stay inside common laptop windows.
for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
  test(`battle view fits a ${size.width}×${size.height} window`, async ({ page }) => {
    await page.setViewportSize(size)
    await newGame(page)
    await page.getByRole('button', { name: '모의 전투' }).click()
    await page.getByRole('button', { name: '전투 시작' }).click()
    const canvas = page.locator('[data-testid=battle-canvas] canvas')
    await expect(canvas).toBeVisible({ timeout: 30_000 })
    const controls = await page.locator('.battle-controls').boundingBox()
    const box = await canvas.boundingBox()
    expect(controls!.y + controls!.height).toBeLessThanOrEqual(size.height)
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width)
    expect(Math.abs(box!.width / box!.height - 12 / 8)).toBeLessThan(0.02)

    // Shrinking the window refits the canvas.
    await page.setViewportSize({ width: size.width, height: Math.max(500, size.height - 150) })
    await expect.poll(async () => {
      const c = await page.locator('.battle-controls').boundingBox()
      return c!.y + c!.height
    }).toBeLessThanOrEqual(Math.max(500, size.height - 150))
  })
}

test('release asks for confirmation; formation cells report selection (review I5, I6)', async ({ page }) => {
  await newGame(page)
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  const rows = page.locator('.mon-cards > li')
  const before = await rows.count()
  const first = page.getByRole('button', { name: / 방출$/ }).first()
  await first.click()
  await expect(page.getByRole('group', { name: /방출 확인/ })).toBeVisible()
  await page.getByRole('button', { name: '취소' }).first().click()
  expect(await rows.count()).toBe(before)
  await page.getByRole('button', { name: / 방출$/ }).first().click()
  await page.getByRole('button', { name: '방출 확인' }).click()
  await expect(rows).toHaveCount(before - 1)

  await page.getByRole('button', { name: '모의 전투' }).click()
  const filled = page.getByRole('group', { name: '진형 칸' }).getByRole('button', { name: /행: (?!빈 칸)/ }).first()
  await expect(filled).toHaveAttribute('aria-pressed', 'false')
  await filled.click()
  await expect(page.getByRole('button', { name: /옮길 포켓몬/ })).toHaveAttribute('aria-pressed', 'true')
})

test('event modal keeps focus inside, makes the page inert, and gives focus back (Codex #5-3, #6-1)', async ({ page }) => {
  await page.goto('/?debug=modal')
  const opener = page.getByRole('button', { name: '모달 열기' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const ok = page.getByRole('dialog').getByRole('button', { name: /확인/ })
  await expect(ok).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(ok).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(ok).toBeFocused()
  await expect(page.locator('main.app')).toHaveAttribute('inert', '')
  // First event confirmed: the next one keeps focus on its button.
  await ok.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /확인/ })).toBeFocused()
  // Last one closed with Esc: focus is back on the opener and the page is live again.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(opener).toBeFocused()
  await expect(page.locator('main.app')).not.toHaveAttribute('inert', '')
})

test('bulk release selects by clicking a card; roles are big buttons (playtest-3 9C)', async ({ page }) => {
  await newGame(page)
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  await page.getByRole('button', { name: '방출할 포켓몬 선택' }).click()
  await page.locator('.mon-cards > li .mon-name').first().click()
  await expect(page.getByRole('button', { name: '선택한 1마리 방출' })).toBeEnabled()
  await page.locator('.mon-cards > li .mon-name').first().click()
  await expect(page.getByRole('button', { name: '선택한 0마리 방출' })).toBeDisabled()

  await page.getByRole('button', { name: '모의 전투' }).click()
  const roles = page.getByRole('group', { name: / 역할$/ }).first()
  await roles.getByRole('button', { name: /후방/ }).click()
  await expect(roles.getByRole('button', { name: /후방/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(roles.getByRole('button', { name: /돌격/ })).toHaveAttribute('aria-pressed', 'false')
})

test('formation cells can be dragged with a mouse and with a finger (playtest-5 B4)', async ({ page }) => {
  await newGame(page)
  await page.getByRole('button', { name: '모의 전투' }).click()
  const grid = page.getByRole('group', { name: '진형 칸' })
  const firstFilled = async () => grid.getByRole('button', { name: /행: (?!빈 칸)/ }).first()
  const filled = await firstFilled()
  const label = (await filled.getAttribute('aria-label'))!
  const who = label.split(': ')[1]!
  const empty = grid.getByRole('button', { name: /빈 칸$/ }).first()
  const emptyLabel = (await empty.getAttribute('aria-label'))!.split(':')[0]!
  await filled.dragTo(empty)
  await expect(grid.getByRole('button', { name: `${emptyLabel}: ${who}` })).toBeVisible()
  // No stray selection after a drag.
  await expect(grid.locator('[aria-pressed=true]')).toHaveCount(0)

  // Touch: drag it back to another empty cell.
  const moved = grid.getByRole('button', { name: `${emptyLabel}: ${who}` })
  await moved.scrollIntoViewIfNeeded()
  const from = (await moved.boundingBox())!
  // The nearest empty cell, so both ends are on screen.
  const empties = grid.getByRole('button', { name: /빈 칸$/ })
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < await empties.count(); i++) {
    const e = (await empties.nth(i).boundingBox())!
    const d = Math.hypot(e.x - from.x, e.y - from.y)
    if (d < bestD) { bestD = d; best = i }
  }
  const target = empties.nth(best)
  const targetLabel = (await target.getAttribute('aria-label'))!.split(':')[0]!
  const to = (await target.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const pt = (b: { x: number; y: number; width: number; height: number }, f = 1) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, f })
  const a = pt(from)
  const b = pt(to)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] })
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(grid.getByRole('button', { name: `${targetLabel}: ${who}` })).toBeVisible()
})

test('Codex #8-4: taking the selected pokemon off the team, then clicking a cell, does not crash', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await newGame(page)
  await page.getByRole('button', { name: '모의 전투' }).click()
  const grid = page.getByRole('group', { name: '진형 칸' })
  const filled = grid.getByRole('button', { name: /행: (?!빈 칸)/ })
  await expect(filled).toHaveCount(2)
  const who = (await filled.first().getAttribute('aria-label'))!.split(': ')[1]!
  await filled.first().click()
  await page.getByRole('button', { name: `${who} 빼기` }).click()
  await grid.getByRole('button', { name: /행: (?!빈 칸)/ }).first().click()
  await grid.getByRole('button', { name: /빈 칸$/ }).first().click()
  expect(errors).toEqual([])
})

test('Codex #8-3: closing the ending popup moves focus to a live control when the opener is disabled', async ({ page }) => {
  await page.goto('/?debug=ending')
  const opener = page.getByRole('button', { name: '모달 열기' })
  await opener.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  // The game ended meanwhile: the control focus came from is now disabled.
  await opener.evaluate(b => b.setAttribute('disabled', ''))
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const focused = await page.evaluate(() => ({ tag: document.activeElement?.tagName, disabled: (document.activeElement as HTMLButtonElement | null)?.disabled }))
  expect(focused).toEqual({ tag: 'BUTTON', disabled: false })
})
