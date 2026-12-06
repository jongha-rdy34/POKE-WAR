import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack, type ContentPack } from '../../../src/content/load.ts'
import type { LegendMoveDef } from '../../../src/content/schema.ts'
import { createRng } from '../../../src/core/rng.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import type { BattleEvent, BattleSetup, BattleUnitSetup } from '../../../src/systems/battle/types.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'

// Codex review #9 (phase 12): regression tests written against the code before the fix.
const base = parseContentPack(readContentDir('content'))
type Ev<T extends BattleEvent['type']> = Extract<BattleEvent, { type: T }>
const unit = (pack: ContentPack, id: string, species: string, x: number, y: number, level = 50, hpShare = 1): BattleUnitSetup =>
  ({ pokemonId: id, species, level, hp: Math.max(1, Math.round(computeStats(pack.species[species]!, level, pack.balance).hp * hpShare)), role: 'hold', cell: { x, y } })
const side = (units: BattleUnitSetup[], tactic: 'aggressive' | 'preserve' = 'aggressive') => ({ faction: null, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units })

describe('Codex #9-1: a retreating (preserve) legend still uses its legend move', () => {
  it('Mewtwo at 10% HP: Psystrike keeps its shape and hits two targets, as when attacking', () => {
    for (const tactic of ['aggressive', 'preserve'] as const) {
      const foes = [unit(base, 'a', 'snorlax', 9, 2, 60), unit(base, 'b', 'snorlax', 9, 5, 60)]
      const setup: BattleSetup = { kind: 'war', attacker: side([unit(base, 'm', 'mewtwo', 2, 3, 70, 0.1)], tactic), defender: side(foes) }
      const log = simulateBattle(setup, createRng(1), base).log
      const i = log.events.findIndex(e => e.type === 'use-move' && e.unit === 0 && e.move === 'psystrike-pw')
      expect(i, tactic).toBeGreaterThanOrEqual(0)
      const use = log.events[i] as Ev<'use-move'>
      expect(use.shape, tactic).toBe('multi-target')
      const hits = new Set(log.events.slice(i + 1).filter(e => e.type === 'damage' && e.unit === 0 && e.tick === use.tick).map(e => (e as Ev<'damage'>).target))
      expect(hits.size, tactic).toBe(2)
    }
  })
})

describe('Codex #9-2: taunt holds for legend moves of every shape', () => {
  const taunt = { id: 'probe', name: 'probe', type: 'rock', class: 'special', power: 10, range: 'inf', accuracy: null, shape: { kind: 'all-enemies' }, taunt: { ticks: 300 }, statuses: [{ kind: 'buff', stat: 'taken', value: -0.8, ticks: 300, to: 'self' }] } as unknown as LegendMoveDef
  it('a taunted Zapdos aims its Thunder Storm (random cell) only at the taunter', () => {
    const pack: ContentPack = { ...base, legendMoves: { ...base.legendMoves, regice: [taunt] } }
    const setup: BattleSetup = {
      kind: 'war',
      attacker: side([unit(pack, 'r', 'regice', 2, 3, 80), unit(pack, 's1', 'snorlax', 0, 0, 60), unit(pack, 's2', 'snorlax', 0, 7, 60), unit(pack, 's3', 'snorlax', 1, 5, 60)]),
      defender: side([unit(pack, 'z', 'zapdos', 10, 3, 60)]),
    }
    let checked = 0
    for (const seed of [1, 2, 3, 4, 5]) {
      const log = simulateBattle(setup, createRng(seed), pack).log
      const t = log.events.find(e => e.type === 'status' && e.kind === 'taunt' && e.target === 4) as Ev<'status'> | undefined
      if (!t) continue
      const down = log.events.find(e => e.type === 'faint' && e.unit === 0)?.tick ?? Infinity
      const storms = log.events.filter(e => e.type === 'use-move' && e.unit === 4 && e.move === 'thunder-storm-pw' && e.tick > t.tick && e.tick < Math.min(t.untilTick, down)) as Ev<'use-move'>[]
      for (const s of storms) { expect(s.target, `seed ${seed}`).toBe(0); checked++ }
    }
    expect(checked).toBeGreaterThan(0)
  })
})
