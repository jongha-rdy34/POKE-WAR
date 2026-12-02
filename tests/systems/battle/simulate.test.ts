import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { battleMove } from '../../../src/content/moves.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import { chooseStep, distance } from '../../../src/systems/battle/grid.ts'
import { BattleSetupError, rangeBand, simulateBattle } from '../../../src/systems/battle/simulate.ts'
import type { BattleLog, BattleSetup, BattleSide, BattleUnitSetup, Cell, Role, Tactic } from '../../../src/systems/battle/types.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'

const pack = parseContentPack(readContentDir('content'))
const full = (species: string, level: number) => computeStats(pack.species[species]!, level, pack.balance).hp

function unit(id: string, species: string, level: number, cell: Cell, role: Role = 'assault', hp?: number): BattleUnitSetup {
  return { pokemonId: id, species, level, hp: hp ?? full(species, level), role, cell }
}
function side(units: BattleUnitSetup[], tactic: Tactic = 'aggressive'): BattleSide {
  return { faction: null, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units }
}
const battle = (attacker: BattleSide, defender: BattleSide, kind: BattleSetup['kind'] = 'war'): BattleSetup => ({ kind, attacker, defender })
const run = (setup: BattleSetup, seed = 1) => simulateBattle(setup, createRng(seed), pack).log

/** Replays move events to know every unit's cell at each event. */
function* withPositions(log: BattleLog) {
  const pos = log.units.map(u => u.start)
  for (const e of log.events) {
    if (e.type === 'move') pos[e.unit] = e.to
    yield { e, pos }
  }
}

describe('simulateBattle', () => {
  const setup = battle(
    side([unit('a1', 'charizard', 40, { x: 1, y: 2 }), unit('a2', 'machamp', 40, { x: 2, y: 4 }, 'hold'), unit('a3', 'alakazam', 40, { x: 0, y: 5 }, 'rear')]),
    side([unit('d1', 'blastoise', 40, { x: 10, y: 3 }), unit('d2', 'golem', 40, { x: 9, y: 5 }, 'hold'), unit('d3', 'gengar', 40, { x: 11, y: 1 }, 'rear')], 'defensive'),
  )

  it('is deterministic for the same setup and seed', () => {
    expect(run(setup, 7)).toEqual(run(setup, 7))
  })

  it('ends with a winner, and HP in the summary matches the last damage events', () => {
    const log = run(setup)
    expect(['attacker', 'defender']).toContain(log.result.winner)
    for (const u of log.units) {
      const last = [...log.events].reverse().find(e => e.type === 'damage' && e.target === u.unit)
      if (last?.type === 'damage') expect(u.hpEnd).toBe(last.hpAfter)
      expect(u.fainted).toBe(u.hpEnd === 0)
    }
  })

  it('melee moves are used only when adjacent; ranged moves only within range', () => {
    for (const seed of [1, 2, 3]) {
      const log = run(setup, seed)
      for (const { e, pos } of withPositions(log)) {
        if (e.type !== 'use-move') continue
        const m = battleMove(pack.moves[e.move]!, pack)
        expect(distance(pos[e.unit]!, pos[e.target]!), `${e.move} at tick ${e.tick}`).toBeLessThanOrEqual(m.range)
      }
    }
    // machamp (close-combat, melee) vs a slow target: it must close in before hitting.
    const melee = run(battle(side([unit('a', 'machamp', 40, { x: 0, y: 3 })]), side([unit('d', 'snorlax', 40, { x: 11, y: 3 }, 'hold')])))
    const first = melee.events.findIndex(e => e.type === 'use-move' && e.move === 'close-combat')
    expect(first).toBeGreaterThan(0)
    expect(melee.events.slice(0, first).some(e => e.type === 'move' && e.unit === 0)).toBe(true)
  })

  it('cooldowns: the same unit never reuses a move before its cooldown', () => {
    const log = run(setup)
    const lastUse = new Map<string, number>()
    for (const e of log.events) {
      if (e.type !== 'use-move') continue
      const key = `${e.unit}:${e.move}`
      const prev = lastUse.get(key)
      if (prev !== undefined) expect(e.tick - prev).toBeGreaterThanOrEqual(battleMove(pack.moves[e.move]!, pack).cooldownTicks)
      lastUse.set(key, e.tick)
    }
  })

  it('area moves hit every enemy within the radius of the target', () => {
    // golem (rock/ground) uses earthquake (area) into a tight cluster.
    const s = battle(
      side([unit('a', 'golem', 60, { x: 2, y: 3 })]),
      side([unit('d1', 'rattata', 5, { x: 9, y: 3 }), unit('d2', 'rattata', 5, { x: 9, y: 4 }), unit('d3', 'rattata', 5, { x: 10, y: 3 })], 'defensive'),
    )
    const log = run(s)
    const i = log.events.findIndex(e => e.type === 'use-move' && e.area)
    expect(i).toBeGreaterThanOrEqual(0)
    const hits = new Set<number>()
    for (const e of log.events.slice(i + 1)) {
      if (e.tick !== log.events[i]!.tick || e.type === 'use-move') break
      if (e.type === 'damage' || e.type === 'miss') hits.add(e.target)
    }
    expect(hits.size).toBeGreaterThan(1)
  })

  it('preserve tactic: units under 30% HP withdraw instead of fighting', () => {
    const s = battle(
      side([unit('a', 'charizard', 40, { x: 2, y: 3 }, 'assault', 10)], 'preserve'),
      side([unit('d', 'blastoise', 40, { x: 9, y: 3 })]),
    )
    const log = run(s)
    expect(log.events.some(e => e.type === 'withdraw' && e.unit === 0)).toBe(true)
    expect(log.events.some(e => e.type === 'use-move' && e.unit === 0)).toBe(false)
    expect(log.units[0]).toMatchObject({ withdrawn: true, fainted: false })
    expect(log.result).toMatchObject({ winner: 'defender', reason: 'wipeout' })
  })

  it('formerly immune pairs now trade damage (R5: 0× → 0.25×)', () => {
    // rattata (tackle, normal) vs misdreavus (lick, ghost) were mutually immune.
    const log = run(battle(side([unit('a', 'rattata', 30, { x: 1, y: 3 })]), side([unit('d', 'misdreavus', 30, { x: 10, y: 3 })]), 'league'))
    const dmg = log.events.filter(e => e.type === 'damage')
    expect(dmg.some(e => e.type === 'damage' && e.amount > 0 && e.effectiveness === 0.25)).toBe(true)
  })

  it('time limit: the higher remaining-HP ratio wins (a tie goes to the defender)', () => {
    // Two Lv100 shuckle barely scratch each other.
    const log = run(battle(side([unit('a', 'shuckle', 100, { x: 1, y: 3 })]), side([unit('d', 'shuckle', 100, { x: 10, y: 3 })]), 'league'))
    expect(log.result.reason).toBe('time-limit')
    expect(log.result.ticks).toBe(pack.balance.battle.grids.league!.tickLimit)
    const ratio = (side: 'attacker' | 'defender') => log.units.filter(u => u.side === side).reduce((a, u) => a + u.hpEnd / u.maxHp, 0)
    expect(log.result.winner).toBe(ratio('attacker') > ratio('defender') ? 'attacker' : 'defender')
  })

  it('rejects invalid setups at the boundary', () => {
    const ok = side([unit('a', 'rattata', 5, { x: 0, y: 0 })])
    expect(() => run(battle(side([unit('a', 'rattata', 5, { x: 5, y: 0 })]), ok))).toThrow(BattleSetupError)
    expect(() => run(battle(ok, side([unit('b', 'rattata', 5, { x: 0, y: 0 })])))).toThrow(BattleSetupError)
    const eleven = Array.from({ length: 11 }, (_, i) => unit(`u${i}`, 'rattata', 5, { x: i % 3, y: Math.floor(i / 3) }))
    expect(() => run(battle(side(eleven), side([unit('d', 'rattata', 5, { x: 11, y: 0 })])))).toThrow(/max 10/)
    const seven = Array.from({ length: 7 }, (_, i) => unit(`u${i}`, 'rattata', 5, { x: i % 2, y: Math.floor(i / 2) }))
    expect(() => run(battle(side(seven), side([unit('d', 'rattata', 5, { x: 9, y: 0 })]), 'league'))).toThrow(/max 6/)
  })
})

describe('chooseStep (R2: side-steps when blocked, never straight back to the previous cell)', () => {
  const free = (blocked: Cell[]) => (c: Cell) => c.x >= 0 && c.y >= 0 && c.x < 12 && c.y < 8 && !blocked.some(b => b.x === c.x && b.y === c.y)

  it('takes the closest improving cell in fixed order', () => {
    expect(chooseStep({ from: { x: 2, y: 3 }, side: 'attacker', goal: { x: 9, y: 3 }, prev: null, isFree: free([]) })).toEqual({ x: 3, y: 3 })
  })

  it('side-steps at equal distance when every improving cell is blocked', () => {
    // Goal straight ahead (distance 7); the three forward cells are blocked by allies.
    const blocked = [{ x: 3, y: 3 }, { x: 3, y: 2 }, { x: 3, y: 4 }]
    const goal = { x: 9, y: 3 }
    expect(chooseStep({ from: { x: 2, y: 3 }, side: 'attacker', goal, prev: null, isFree: free(blocked) })).toEqual({ x: 2, y: 2 })
    // Not back to the previous cell: the other side instead.
    expect(chooseStep({ from: { x: 2, y: 3 }, side: 'attacker', goal, prev: { x: 2, y: 2 }, isFree: free(blocked) })).toEqual({ x: 2, y: 4 })
    // Fully boxed in (no free cell at equal or better distance) → stay.
    const boxed = [...blocked, { x: 2, y: 2 }, { x: 2, y: 4 }]
    expect(chooseStep({ from: { x: 2, y: 3 }, side: 'attacker', goal, prev: null, isFree: free(boxed) })).toBeNull()
  })
})

describe('performance (SPEC: 10:10 battle < 50ms)', async () => {
  const { bench } = await import('../../../scripts/lib/battle-bench.ts')
  it('random 10:10 war battles average under 50ms and never hit an endless loop', () => {
    const r = bench(pack, createRng(11), 'war', 20)
    expect(r.msAvg).toBeLessThan(50)
    expect(r.avgTicks).toBeLessThanOrEqual(pack.balance.battle.grids.war!.tickLimit)
  })
})

describe('range-band damage (SPEC-delta-balance-capture §2)', () => {
  it('melee / mid / long bands multiply damage by balance.battle.rangeBand', () => {
    const setup = battle(side([unit('a', 'machamp', 50, { x: 2, y: 3 })]), side([unit('d', 'snorlax', 50, { x: 9, y: 3 }, 'hold')]))
    const firstHit = (melee: number) => {
      const p = { ...pack, balance: { ...pack.balance, battle: { ...pack.balance.battle, rangeBand: { ...pack.balance.battle.rangeBand, melee } } } }
      const e = simulateBattle(setup, createRng(1), p).log.events.find(x => x.type === 'damage' && x.unit === 0)
      return e?.type === 'damage' ? e.amount : 0
    }
    expect(firstHit(3)).toBeGreaterThan(firstHit(1.5) * 1.8)
    expect(rangeBand(1, pack)).toBe('melee')
    expect(rangeBand(pack.balance.moves.range.mid, pack)).toBe('mid')
    expect(rangeBand(pack.balance.moves.range.long, pack)).toBe('long')
  })
})

describe('movement by base speed band (SPEC-delta-balance-capture §3)', () => {
  const firstMoveBurst = (species: string) => {
    const log = run(battle(side([unit('a', species, 50, { x: 0, y: 3 })]), side([unit('d', 'snorlax', 50, { x: 11, y: 3 }, 'hold')])))
    const first = log.events.find(e => e.type === 'move' && e.unit === 0)!
    return log.events.filter(e => e.type === 'move' && e.unit === 0 && e.tick === first.tick).length
  }
  it('base speed 30 (snorlax) moves 1 tile per step, 80 (machamp 55 → 2), 102 (garchomp) 3 tiles', () => {
    expect(pack.species.snorlax!.baseStats.speed).toBeLessThan(50)
    expect(firstMoveBurst('snorlax')).toBe(1)
    expect(firstMoveBurst('machamp')).toBe(2)
    expect(pack.species.garchomp!.baseStats.speed).toBe(102)
    expect(firstMoveBurst('garchomp')).toBe(3)
  })

  it('each tile is its own move event and every tile is adjacent to the previous one', () => {
    const log = run(battle(side([unit('a', 'garchomp', 50, { x: 0, y: 3 })]), side([unit('d', 'snorlax', 50, { x: 11, y: 3 }, 'hold')])))
    for (const e of log.events) if (e.type === 'move') expect(distance(e.from, e.to)).toBe(1)
  })
})

