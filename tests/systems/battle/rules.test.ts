/**
 * One small deterministic scenario per SPEC-battle rule that survived the review's
 * mutation run (review I3). Rules driven by a balance number are checked by changing
 * only that number: the same seed consumes the RNG identically, so the first affected
 * damage event must scale exactly by the change (± rounding).
 */
import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack, type ContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import { distance } from '../../../src/systems/battle/grid.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import { pickTarget, type ChooserView, type TargetView } from '../../../src/systems/battle/targeting.ts'
import type { BattleLog, BattleSetup, BattleSide, BattleUnitSetup, Cell, Role, Tactic } from '../../../src/systems/battle/types.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'

const pack = parseContentPack(readContentDir('content'))
const variant = (edit: (p: ContentPack) => void): ContentPack => {
  const p = structuredClone(pack)
  edit(p)
  return p
}
const unit = (id: string, species: string, cell: Cell, role: Role = 'assault', level = 40): BattleUnitSetup =>
  ({ pokemonId: id, species, level, hp: computeStats(pack.species[species]!, level, pack.balance).hp, role, cell })
const side = (units: BattleUnitSetup[], tactic: Tactic = 'aggressive'): BattleSide =>
  ({ faction: null, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units })
const run = (setup: BattleSetup, content = pack, seed = 3) => simulateBattle(setup, createRng(seed), content).log
const war = (a: BattleUnitSetup[], d: BattleUnitSetup[], at: Tactic = 'aggressive', dt: Tactic = 'aggressive'): BattleSetup =>
  ({ kind: 'war', attacker: side(a, at), defender: side(d, dt) })

function firstDamageTo(log: BattleLog, target: number): number {
  const e = log.events.find(x => x.type === 'damage' && x.target === target)
  if (e?.type !== 'damage') throw new Error('no damage')
  return e.amount
}
/** Every cell each unit stood on, in event order. */
function trail(log: BattleLog, idx: number): Cell[] {
  return [log.units[idx]!.start, ...log.events.flatMap(e => (e.type === 'move' && e.unit === idx ? [e.to] : []))]
}
const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1)

describe('SPEC-battle rules guarded against mutation (review I3)', () => {
  it('§5 area moves deal ×areaMultiplier when they hit two or more, ×1 on a single hit', () => {
    // golem's earthquake (area, range 3); two snorlax side by side walk into it.
    const two = war([unit('g', 'golem', { x: 2, y: 3 }, 'hold')], [unit('s1', 'snorlax', { x: 9, y: 3 }), unit('s2', 'snorlax', { x: 9, y: 4 })])
    const half = variant(p => { p.balance.battle.areaMultiplier = 0.5 })
    const none = variant(p => { p.balance.battle.areaMultiplier = 1 })
    const firstArea = (log: BattleLog) => {
      const use = log.events.findIndex(e => e.type === 'use-move' && e.area)
      const hits = log.events.slice(use + 1).filter((e, i, all) => e.type === 'damage' && all.slice(0, i).every(x => x.type === 'damage' || x.type === 'miss'))
      return hits.map(e => (e.type === 'damage' ? e.amount : 0))
    }
    const full = firstArea(run(two, none))
    expect(full.length).toBe(2)
    firstArea(run(two, half)).forEach((amount, i) => near(amount, full[i]! * 0.5))
    // A single snorlax: the multiplier must not apply.
    const one = war([unit('g', 'golem', { x: 2, y: 3 }, 'hold')], [unit('s1', 'snorlax', { x: 9, y: 3 })])
    expect(firstArea(run(one, half))).toEqual(firstArea(run(one, none)))
  })

  it('§6 damage taken scales with the target role (rear) and tactic (defensive)', () => {
    const setup = war([unit('a', 'alakazam', { x: 2, y: 3 })], [unit('d', 'snorlax', { x: 9, y: 3 }, 'rear')], 'aggressive', 'defensive')
    const base = firstDamageTo(run(setup), 1)
    const rearHalf = variant(p => { p.balance.battle.roles.rear!.taken = pack.balance.battle.roles.rear!.taken / 2 })
    const defHalf = variant(p => { p.balance.battle.tactics.defensive!.taken = pack.balance.battle.tactics.defensive!.taken / 2 })
    near(firstDamageTo(run(setup, rearHalf), 1), base / 2)
    near(firstDamageTo(run(setup, defHalf), 1), base / 2)
  })

  it('§2 units act in descending speed order (attacker first on ties)', () => {
    // slowbro (30) vs alakazam (120): neither reaches at tick 1, so both move; the fast one moves first.
    const slowFirst = run(war([unit('s', 'slowbro', { x: 2, y: 3 })], [unit('f', 'alakazam', { x: 9, y: 3 })]))
    expect(slowFirst.events[0]).toMatchObject({ tick: 1, type: 'move', unit: 1 })
    const fastFirst = run(war([unit('f', 'alakazam', { x: 2, y: 3 })], [unit('s', 'slowbro', { x: 9, y: 3 })]))
    expect(fastFirst.events[0]).toMatchObject({ tick: 1, type: 'move', unit: 0 })
    const tie = run(war([unit('a', 'alakazam', { x: 2, y: 3 })], [unit('b', 'alakazam', { x: 9, y: 3 })]))
    expect(tie.events[0]).toMatchObject({ tick: 1, unit: 0 })
  })

  it('§5 accuracy: a 0% move only misses; with accuracy off it always hits', () => {
    const setup = war([unit('m', 'machamp', { x: 2, y: 3 })], [unit('s', 'snorlax', { x: 9, y: 3 }, 'hold')])
    const blind = variant(p => { p.moves['close-combat']!.accuracy = 0 })
    const log = run(setup, blind)
    const mine = log.events.filter(e => (e.type === 'damage' || e.type === 'miss') && e.unit === 0)
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.every(e => e.type === 'miss')).toBe(true)
    const off = variant(p => { p.moves['close-combat']!.accuracy = 0; p.balance.battle.useAccuracy = false })
    expect(run(setup, off).events.some(e => e.type === 'miss')).toBe(false)
  })

  it('§6 a rear unit with reach ≥ 2 steps back from an adjacent enemy', () => {
    // alakazam (rear, psychic r4) vs machamp (melee): every step taken while adjacent must be a retreat.
    const log = run(war([unit('r', 'alakazam', { x: 2, y: 3 }, 'rear')], [unit('m', 'machamp', { x: 9, y: 3 })]))
    const pos = log.units.map(u => u.start)
    let retreats = 0
    for (const e of log.events) {
      if (e.type !== 'move') continue
      if (e.unit === 0 && distance(e.from, pos[1]!) <= 1) {
        // Away when possible; otherwise an equal-distance side step (R2), never closer.
        expect(distance(e.to, pos[1]!)).toBeGreaterThanOrEqual(1)
        if (distance(e.to, pos[1]!) > 1) retreats++
      }
      pos[e.unit] = e.to
    }
    expect(retreats).toBeGreaterThan(0)
  })

  it('§6 hold units advance at most holdAdvance columns past their deploy zone', () => {
    const { deployColumns, width } = pack.balance.battle.grids.war!
    const adv = pack.balance.battle.holdAdvance
    // machamp (2 tiles/step) holds against a slow snorlax (1 tile/step): it reaches its limit long before
    // snorlax arrives, so without the limit it would keep walking to meet it.
    const a = run(war([unit('m', 'machamp', { x: 2, y: 3 }, 'hold')], [unit('s', 'snorlax', { x: 9, y: 3 }, 'hold')]))
    const ax = trail(a, 0).map(c => c.x)
    expect(Math.max(...ax)).toBe(deployColumns - 1 + adv)
    const d = run(war([unit('s', 'snorlax', { x: 2, y: 3 }, 'hold')], [unit('m', 'machamp', { x: 9, y: 3 }, 'hold')]))
    const dx = trail(d, 1).map(c => c.x)
    expect(Math.min(...dx)).toBe(width - deployColumns - adv)
  })

  it('§5 hold targets the lowest HP ratio, rear the lowest HP', () => {
    const user = (role: Role): ChooserView => ({ cell: { x: 0, y: 0 }, role, types: ['normal'], moves: [], stab: 1.5 })
    const big: TargetView = { idx: 0, cell: { x: 1, y: 0 }, hp: 50, maxHp: 200, types: ['normal'] } // 25%
    const small: TargetView = { idx: 1, cell: { x: 1, y: 1 }, hp: 40, maxHp: 50, types: ['normal'] } // 80%
    expect(pickTarget(user('hold'), [small, big], false)?.idx).toBe(0)
    expect(pickTarget(user('rear'), [small, big], false)?.idx).toBe(1)
  })
})
