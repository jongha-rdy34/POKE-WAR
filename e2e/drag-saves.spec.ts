import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// B1: the user's own saves (docs/bugs). Dragging must work on a loaded game, with a finger as well
// as a mouse, and reach the bench of a long roster by scrolling while dragging.
async function load(page: Page, file: string) {
  await page.goto('/')
  const json = await readFile(`e2e/fixtures/${file}`)
  await page.locator('input[type=file]').setInputFiles({ name: file, mimeType: 'application/json', buffer: json })
  await page.getByRole('tab', { name: '포켓몬·부대' }).click()
  await page.waitForLoadState('networkidle')
  return {
    bench: page.getByRole('region', { name: '대기' }),
    squad: page.locator('.army-zones').getByRole('region', { name: '1부대' }),
  }
}
const center = async (l: import('@playwright/test').Locator) => {
  await l.scrollIntoViewIfNeeded()
  const b = (await l.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test('B1 hoenn save: bench to squad and back with the mouse', async ({ page }) => {
  const { bench, squad } = await load(page, 'drag-bug-hoenn-y1m1.json')
  await bench.locator('.army-chip').first().dragTo(squad)
  await expect(squad.locator('.army-chip')).toHaveCount(2)
  await squad.locator('.army-chip').first().dragTo(bench)
  await expect(squad.locator('.army-chip')).toHaveCount(1)
  await expect(page.locator('.army-toast')).toHaveCount(0)
})

test('B1 hoenn save: dragging with a finger (touch pointer events)', async ({ page }) => {
  const { bench, squad } = await load(page, 'drag-bug-hoenn-y1m1.json')
  const cdp = await page.context().newCDPSession(page)
  const from = await center(bench.locator('.army-chip').first())
  const to = await center(squad)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: p.x, y: p.y }] })
  await touch('touchStart', from)
  for (let i = 1; i <= 8; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 })
  await touch('touchEnd', to)
  await expect(squad.locator('.army-chip')).toHaveCount(2)
})

test('B1 johto save: a full squad member dragged to the far bench, scrolling on the way', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 })
  const { bench, squad } = await load(page, 'drag-bug-johto-y2m10.json')
  const before = await bench.locator('.army-chip').count()
  const from = await center(squad.locator('.army-chip').first())
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, 590, { steps: 5 })
  // Hold near the bottom edge until the bench comes into view, then drop on it.
  await expect(async () => {
    await page.mouse.move(from.x + 1, 590)
    expect((await bench.boundingBox())!.y).toBeLessThan(500)
  }).toPass({ timeout: 10_000 })
  const to = await center(bench.locator('header'))
  await page.mouse.move(to.x, to.y, { steps: 3 })
  await page.mouse.up()
  await expect(bench.locator('.army-chip')).toHaveCount(before + 1)
  // Dropping a bench pokemon onto a member of a full squad swaps the two.
  await bench.locator('.army-chip').first().dragTo(squad.locator('.army-chip').first())
  await expect(squad.locator('.army-chip')).toHaveCount(10)
  await expect(page.locator('.army-toast')).toHaveCount(0)
})

test('Codex #7-1: lifting another finger does not drop the dragged pokemon', async ({ page }) => {
  const { bench, squad } = await load(page, 'drag-bug-hoenn-y1m1.json')
  const from = await center(bench.locator('.army-chip').first())
  const to = await center(squad)
  await page.evaluate(([f, t]) => {
    const fire = (type: string, id: number, p: { x: number; y: number }, at: EventTarget) =>
      at.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: p.x, clientY: p.y, button: 0, bubbles: true, isPrimary: id === 1 }))
    fire('pointerdown', 1, f!, document.elementFromPoint(f!.x, f!.y)!)
    fire('pointermove', 1, t!, window)
    fire('pointerup', 2, t!, window)
  }, [from, to])
  await page.waitForTimeout(100)
  await expect(squad.locator('.army-chip')).toHaveCount(1)
  await page.evaluate(t => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: t.x, clientY: t.y, bubbles: true })), to)
  await expect(squad.locator('.army-chip')).toHaveCount(2)
})

test('Codex #7-2: the repair notice of an imported save stays after the autosave', async ({ page }) => {
  const save = JSON.parse(await readFile('e2e/fixtures/drag-bug-hoenn-y1m1.json', 'utf8'))
  save.factions.find((f: { id: string }) => f.id === 'hoenn').squads[0].pokemonIds.push('pk-missing')
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(save)) })
  await expect(page.locator('.turn-bar')).toBeVisible()
  await expect(page.locator('.save-warning')).toContainText('세이브를 고쳐서 불러왔습니다')
  await page.waitForTimeout(500)
  await expect(page.locator('.save-warning')).toContainText('세이브를 고쳐서 불러왔습니다')
})

test('playtest-5 I4: pick several pokemon and move them together; sort a squad by level', async ({ page }) => {
  const { bench, squad } = await load(page, 'drag-bug-johto-y2m10.json')
  const benchBefore = await bench.locator('.army-chip').count()
  await page.getByRole('button', { name: '여러 마리 옮기기' }).click()
  await squad.locator('.army-chip button').nth(0).click()
  await squad.locator('.army-chip button').nth(1).click()
  await expect(page.getByRole('button', { name: '2마리 옮기기' })).toBeEnabled()
  await page.getByRole('group', { name: '여러 마리 옮기기' }).getByRole('combobox').selectOption({ label: '대기' })
  await page.getByRole('button', { name: '2마리 옮기기' }).click()
  await expect(bench.locator('.army-chip')).toHaveCount(benchBefore + 2)
  await expect(squad.locator('.army-chip')).toHaveCount(8)
  await squad.getByRole('button', { name: '1부대 레벨순 정렬' }).click()
  const levels = await squad.locator('.army-chip small').allTextContents()
  const nums = levels.map(t => Number(t.replace('Lv', '')))
  expect(nums).toEqual([...nums].sort((a, b) => b - a))
})

test('Codex #8-1: a second finger cannot take over a drag in progress', async ({ page }) => {
  const { bench, squad } = await load(page, 'drag-bug-hoenn-y1m1.json')
  const from = await center(bench.locator('.army-chip').first())
  const other = await center(squad.locator('.army-chip').first())
  const to = await center(squad)
  await page.evaluate(([f, o, t]) => {
    const fire = (type: string, id: number, p: { x: number; y: number }, at: EventTarget) =>
      at.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: p.x, clientY: p.y, button: 0, bubbles: true, isPrimary: id === 1 }))
    fire('pointerdown', 1, f!, document.elementFromPoint(f!.x, f!.y)!)
    fire('pointermove', 1, t!, window)
    // Finger 2 presses another pokemon and lifts on the bench: ignored.
    fire('pointerdown', 2, o!, document.elementFromPoint(o!.x, o!.y)!)
    fire('pointermove', 2, f!, window)
    fire('pointerup', 2, f!, window)
    fire('pointerup', 1, t!, window)
  }, [from, other, to])
  // Finger 1's pokemon joined the squad; the squad's own member stayed.
  await expect(squad.locator('.army-chip')).toHaveCount(2)
  await expect(bench.locator('.army-chip')).toHaveCount(0)
})
