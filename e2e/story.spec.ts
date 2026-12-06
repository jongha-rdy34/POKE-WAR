import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

type Ev = { type: string; turn: number; nodeId?: string; replay?: unknown; top6?: Record<string, number> }

// playtest-7 C6: the story of the playtest-7 defeat — timeline, level graph, scores, and a replay.
test('C6: story screen from the result panel, with a battle replay', async ({ page }) => {
  await page.goto('/')
  const save = JSON.parse(await readFile('docs/bugs/playtest7-kanto-y3m7.json', 'utf8')) as { log: Ev[] }
  // The save predates C6: add monthly levels and a replay to the fall of Saffron, as a new save keeps them.
  for (const e of save.log) if (e.type === 'turn-ended') e.top6 = { kanto: 20 + e.turn, johto: 22 + e.turn * 1.5, hoenn: 21 + e.turn }
  const side = (faction: string, tactic: string, species: string, level: number, x: number) => ({
    faction, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 },
    units: [{ pokemonId: `${faction}-1`, species, level, hp: 200, role: 'assault', cell: { x, y: 3 } }],
  })
  save.log.find(e => e.type === 'invasion' && e.nodeId === 'saffron-city')!.replay = {
    setup: { kind: 'war', attacker: side('johto', 'aggressive', 'typhlosion', 60, 1), defender: side('kanto', 'defensive', 'charizard', 55, 10) },
    rng: [1, 2, 3, 4],
  }
  await page.locator('input[type=file]').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(save)) })
  await page.getByRole('button', { name: '경위 보기' }).click()
  const story = page.getByRole('region', { name: /경위/ })
  await expect(story.getByRole('heading', { name: /경위/ })).toBeFocused()
  await expect(story.locator('.story-timeline li')).not.toHaveCount(0)
  await expect(story.getByText(/수도 .*을\(를\) 잃음/).first()).toBeVisible()
  await expect(story.getByRole('img', { name: /상위 6마리 평균 레벨/ })).toBeVisible()
  await expect(story.locator('.story-score tbody tr')).toHaveCount(3)
  if (process.env.SHOTS) await story.screenshot({ path: 'docs/screenshots/phase13/c6-story.png' })
  await story.getByRole('button', { name: '전투 다시보기' }).click()
  await expect(page.getByText('전투 다시보기 — 결과는 이미 반영되어')).toBeVisible()
  await page.getByRole('button', { name: '건너뛰기' }).click()
  // Back on the map with the story still open.
  await expect(page.getByRole('region', { name: /경위/ })).toBeVisible({ timeout: 15_000 })
})
