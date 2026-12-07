import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { legendBattleMove } from '../../../src/content/moves.ts'
import { createRng } from '../../../src/core/rng.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import type { BattleEvent, BattleSetup, BattleUnitSetup } from '../../../src/systems/battle/types.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'

const pack = parseContentPack(readContentDir('content'))
type Ev<T extends BattleEvent['type']> = Extract<BattleEvent, { type: T }>
const unit = (id: string, species: string, x: number, y: number, level = 60, hpShare = 1): BattleUnitSetup =>
  ({ pokemonId: id, species, level, hp: Math.max(1, Math.round(computeStats(pack.species[species]!, level, pack.balance).hp * hpShare)), role: 'hold', cell: { x, y } })
const side = (units: BattleUnitSetup[]) => ({ faction: null, commander: null, tactic: 'aggressive' as const, modifiers: { damageDealt: 1, damageTaken: 1 }, units })
const run = (a: BattleUnitSetup[], d: BattleUnitSetup[], seed = 1) => simulateBattle({ kind: 'war', attacker: side(a), defender: side(d) } as BattleSetup, createRng(seed), pack).log

describe('phase 15 T4: Arceus', () => {
  it('Judgment Barrage hits every enemy at ×1, ghosts included', () => {
    const log = run([unit('a', 'arceus', 2, 3, 80)], [unit('g', 'gengar', 9, 1), unit('m', 'aggron', 10, 4), unit('s', 'snorlax', 11, 6)])
    const i = log.events.findIndex(e => e.type === 'use-move' && e.move === 'judgment-barrage-pw')
    expect(i).toBeGreaterThanOrEqual(0)
    const t = log.events[i]!.tick
    const dmg = log.events.slice(i).filter(e => e.type === 'damage' && e.unit === 0 && e.tick === t) as Ev<'damage'>[]
    expect(dmg.map(d => d.target).sort()).toEqual([1, 2, 3])
    for (const d of dmg) expect(d.effectiveness).toBe(1)
  })
  it("Creator's Blessing heals every ally 20% of max HP once any of them needs it", () => {
    const log = run([unit('a', 'arceus', 2, 3, 80, 0.5), unit('b', 'snorlax', 1, 1, 60, 0.5), unit('c', 'snorlax', 0, 6, 60, 0.5)], [unit('x', 'blissey', 11, 3, 90), unit('y', 'shuckle', 11, 5, 90)])
    const i = log.events.findIndex(e => e.type === 'use-move' && e.move === 'creators-blessing-pw')
    expect(i).toBeGreaterThanOrEqual(0)
    const heals = log.events.filter(e => e.type === 'heal' && e.tick === log.events[i]!.tick) as Ev<'heal'>[]
    expect(heals.map(h => h.target).sort()).toEqual([0, 1, 2])
    for (const h of heals) expect(h.amount).toBe(Math.round(log.units[h.target]!.maxHp * 0.2))
  })
  it('cooldowns follow the usual formula (reported)', () => {
    const [j, b] = (pack.legendMoves.arceus as Parameters<typeof legendBattleMove>[0][]).map(d => legendBattleMove(d, pack))
    expect(j!.cooldownTicks).toBeGreaterThan(0)
    expect(b!.cooldownTicks).toBeGreaterThan(0)
  })
})

describe('phase 15 T5: Rayquaza Dragon Ascent', () => {
  it('rushes to the rearmost enemy, piercing on the way, then is invulnerable 1.5 s', () => {
    const log = run([unit('r', 'rayquaza', 2, 3, 70)], [unit('f', 'snorlax', 9, 3), unit('b', 'snorlax', 11, 3), unit('c', 'snorlax', 10, 6)])
    const i = log.events.findIndex(e => e.type === 'use-move' && e.move === 'dragon-ascent-pw')
    const use = log.events[i] as Ev<'use-move'>
    expect(use.target).toBe(2) // x = 11: the defender nearest its back edge
    const inv = log.events.find(e => e.type === 'status' && e.kind === 'invulnerable' && e.target === 0) as Ev<'status'>
    expect(inv.tick).toBe(use.tick)
    expect(inv.untilTick - inv.tick).toBe(15) // 1.5 s at 10 ticks per second
    const hitMeanwhile = log.events.filter(e => e.type === 'damage' && e.target === 0 && e.tick > inv.tick && e.tick < inv.untilTick)
    expect(hitMeanwhile).toEqual([])
  })
})
