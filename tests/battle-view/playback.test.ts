import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { createPlayback, TWEEN_TICKS } from '../../src/battle-view/playback.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { createRng } from '../../src/core/rng.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import { LOG_1V1 } from '../fixtures/battle-1v1.ts'
import { randomSetup, speciesPool } from '../../scripts/lib/battle-bench.ts'

const pack = parseContentPack(readContentDir('content'))

describe('playback (pure replay of a BattleLog)', () => {
  it('starts at the setup cells with starting HP, all visible', () => {
    const p = createPlayback(LOG_1V1)
    const s = p.at(0)
    expect(s.units.map(u => [u.x, u.y, u.hp, u.visible])).toEqual([[2, 3, 153, true], [9, 3, 70, true]])
  })

  it('tweens moves over TWEEN_TICKS', () => {
    const p = createPlayback(LOG_1V1)
    expect(p.at(1).units[0]!.x).toBeCloseTo(2, 5)
    expect(p.at(1 + TWEEN_TICKS / 2).units[0]!.x).toBeCloseTo(2.5, 5)
    expect(p.at(1 + TWEEN_TICKS).units[0]!.x).toBeCloseTo(3, 5)
  })

  it('several tiles moved in one tick tween along the path (multi-tile movement)', () => {
    const log = structuredClone(LOG_1V1)
    log.events = [
      { tick: 1, type: 'move', unit: 0, from: { x: 2, y: 3 }, to: { x: 3, y: 3 } },
      { tick: 1, type: 'move', unit: 0, from: { x: 3, y: 3 }, to: { x: 4, y: 2 } },
      { tick: 1, type: 'move', unit: 0, from: { x: 4, y: 2 }, to: { x: 5, y: 2 } },
    ]
    const p = createPlayback(log)
    expect(p.at(1).units[0]).toMatchObject({ x: 2, y: 3 })
    const mid = p.at(1 + TWEEN_TICKS / 2).units[0]!
    expect(mid.x).toBeCloseTo(3.5, 5)
    expect(mid.y).toBeCloseTo(2.5, 5)
    expect(p.at(1 + TWEEN_TICKS).units[0]).toMatchObject({ x: 5, y: 2 })
  })

  it('applies damage and faint at their tick; effects are active right after use-move', () => {
    const p = createPlayback(LOG_1V1)
    expect(p.at(11).units[1]!.hp).toBe(70)
    expect(p.at(12).units[1]!.hp).toBe(0)
    expect(p.at(12).units[1]!.fainting).toBe(true)
    expect(p.at(12 + 30).units[1]!.visible).toBe(false)
    expect(p.at(12).effects.map(e => e.move)).toContain('fire-blast')
  })

  it('a full 10:10 log replayed to the end matches the log HP (T20 criterion)', () => {
    const pool = speciesPool(pack, 'any')
    for (const seed of [1, 2, 3]) {
      const r = randomSetup(createRng(seed), pack, 'war', pool, pool)
      const { log } = simulateBattle(r.setup, r.rng, pack)
      const end = createPlayback(log).at(log.result.ticks + 100)
      expect(end.units.map(u => u.hp)).toEqual(log.units.map(u => u.hpEnd))
      expect(createPlayback(log).duration).toBeGreaterThanOrEqual(log.result.ticks)
    }
  })
})

describe('type-matchup captions (C5)', async () => {
  const { CAPTION_TICKS, CAPTION_TEXT } = await import('../../src/battle-view/playback.ts')
  const log = (effectiveness: number, miss = false) => ({
    ...LOG_1V1,
    events: [
      miss
        ? { tick: 10, type: 'miss' as const, unit: 0, target: 1 }
        : { tick: 10, type: 'damage' as const, unit: 0, target: 1, amount: 5, hpAfter: Math.max(0, LOG_1V1.units[1]!.hpStart - 5), effectiveness },
    ],
  })

  it('shows a caption over the target for super effective, not very effective, no effect and misses', () => {
    expect(createPlayback(log(2)).at(11).captions).toEqual([{ unit: 1, kind: 'super', progress: 1 / CAPTION_TICKS }])
    expect(createPlayback(log(0.5)).at(11).captions[0]!.kind).toBe('weak')
    expect(createPlayback(log(0)).at(11).captions[0]!.kind).toBe('immune')
    expect(createPlayback(log(1, true)).at(11).captions[0]!.kind).toBe('miss')
    expect(createPlayback(log(1)).at(11).captions).toEqual([])
    expect(CAPTION_TEXT.super).toBe('효과가 굉장했다!')
  })

  it('fades out after CAPTION_TICKS', () => {
    expect(createPlayback(log(2)).at(10 + CAPTION_TICKS).captions).toEqual([])
  })
})
