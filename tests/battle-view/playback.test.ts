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
