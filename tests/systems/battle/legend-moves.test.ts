import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack, type ContentPack } from '../../../src/content/load.ts'
import type { LegendMoveDef } from '../../../src/content/schema.ts'
import { createRng } from '../../../src/core/rng.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import type { BattleEvent, BattleLog, BattleSetup, BattleUnitSetup, Cell } from '../../../src/systems/battle/types.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'

// phase 12 L3: legend move primitives P1 shape, P2 power, P7 rush / vanish, P8 channel / delay, P9 direction.
const base = parseContentPack(readContentDir('content'))
const def = (d: Partial<LegendMoveDef> & Pick<LegendMoveDef, 'id' | 'shape'>): LegendMoveDef =>
  ({ name: d.id, type: 'psychic', class: 'special', power: 90, range: 'inf', accuracy: null, ...d }) as LegendMoveDef
const withMoves = (moves: LegendMoveDef[], species = 'mewtwo'): ContentPack => ({ ...base, legendMoves: { [species]: moves } })

const unit = (pack: ContentPack, id: string, species: string, x: number, y: number, level = 50, hpShare = 1): BattleUnitSetup =>
  ({ pokemonId: id, species, level, hp: Math.max(1, Math.round(computeStats(pack.species[species]!, level, pack.balance).hp * hpShare)), role: 'hold', cell: { x, y } })
const side = (units: BattleUnitSetup[]) => ({ faction: null, commander: null, tactic: 'aggressive' as const, modifiers: { damageDealt: 1, damageTaken: 1 }, units })
/** Mewtwo (unit 0) against a wall of sturdy defenders spread over the defender columns. */
function battle(pack: ContentPack, opts: { hpShare?: number; foes?: number; seed?: number } = {}): BattleLog {
  const foes = Array.from({ length: opts.foes ?? 8 }, (_, i) => unit(pack, `f${i}`, 'snorlax', 9 + (i % 3), Math.floor(i / 3) * 2 + (i % 2), 60))
  const setup: BattleSetup = { kind: 'war', attacker: side([unit(pack, 'm', 'mewtwo', 2, 3, 50, opts.hpShare ?? 1)]), defender: side(foes) }
  return simulateBattle(setup, createRng(opts.seed ?? 1), pack).log
}

/** Unit positions just before event `index`. */
function positions(log: BattleLog, index: number): Cell[] {
  const pos = log.units.map(u => u.start)
  log.events.slice(0, index).forEach(e => { if (e.type === 'move' || e.type === 'dash' || e.type === 'teleport') pos[e.unit] = e.to })
  return pos
}
const gone = (log: BattleLog, index: number) => new Set(log.events.slice(0, index).filter(e => e.type === 'faint' || e.type === 'withdraw').map(e => e.unit))
/** Damage events that belong to the use-move at `index` (same unit, same tick, before its next action). */
function hitsOf(log: BattleLog, index: number): number[] {
  const use = log.events[index] as Extract<BattleEvent, { type: 'use-move' }>
  const out: number[] = []
  for (const e of log.events.slice(index + 1)) {
    if (e.tick !== use.tick || (e.type === 'use-move' && e.unit === use.unit)) break
    if (e.type === 'damage' && e.unit === use.unit) out.push(e.target)
  }
  return out
}
const uses = (log: BattleLog, move: string) => log.events.map((e, i) => [e, i] as const).filter(([e]) => e.type === 'use-move' && e.move === move)
const at = (cells: Cell[], c: Cell) => cells.some(x => x.x === c.x && x.y === c.y)

describe('legend move primitives (phase 12 L3)', () => {
  it('a cell shape hits exactly the enemies standing on its cells (front rect, target square, self square)', () => {
    for (const shape of [{ kind: 'front-rect', length: 12, width: 5 }, { kind: 'target-square', size: 3 }, { kind: 'self-square', size: 21 }] as const) {
      const log = battle(withMoves([def({ id: 'probe', shape })]))
      const list = uses(log, 'probe')
      expect(list.length, shape.kind).toBeGreaterThan(0)
      for (const [e, i] of list) {
        const cells = (e as Extract<BattleEvent, { type: 'use-move' }>).cells!
        const pos = positions(log, i)
        const out = gone(log, i)
        const standing = log.units.filter(u => u.side === 'defender' && !out.has(u.unit) && at(cells, pos[u.unit]!)).map(u => u.unit).sort()
        expect(hitsOf(log, i).sort(), shape.kind).toEqual(standing)
      }
    }
  })

  it('front shapes face the enemy (P9): the attacker covers higher x than itself', () => {
    const log = battle(withMoves([def({ id: 'probe', shape: { kind: 'front-rect', length: 3, width: 3 }, range: null })]))
    for (const [e, i] of uses(log, 'probe')) {
      const me = positions(log, i)[0]!
      expect((e as Extract<BattleEvent, { type: 'use-move' }>).cells!.every(c => c.x > me.x)).toBe(true)
    }
  })

  it('multi-target hits two different enemies; all-enemies hits everyone; a line hits at most `pierce` in order', () => {
    const multi = battle(withMoves([def({ id: 'probe', shape: { kind: 'multi-target', count: 2 } })]))
    const [, mi] = uses(multi, 'probe')[0]!
    expect(new Set(hitsOf(multi, mi)).size).toBe(2)
    const all = battle(withMoves([def({ id: 'probe', shape: { kind: 'all-enemies' }, power: 10 })]))
    const [, ai] = uses(all, 'probe')[0]!
    expect(hitsOf(all, ai)).toHaveLength(8)
    const line = battle(withMoves([def({ id: 'probe', shape: { kind: 'line', pierce: 2 } })]))
    for (const [, i] of uses(line, 'probe')) expect(hitsOf(line, i).length).toBeLessThanOrEqual(2)
  })

  it('HP-scaled power (P2): Water Spout hits harder at full HP', () => {
    const spout = (hpShare: number) => {
      const log = battle(withMoves([def({ id: 'probe', type: 'water', shape: { kind: 'multi-target', count: 4 }, power: 150, hpPower: 150 })]), { hpShare })
      const [, i] = uses(log, 'probe')[0]!
      const e = log.events.slice(i).find(x => x.type === 'damage')!
      return (e as Extract<BattleEvent, { type: 'damage' }>).amount
    }
    expect(spout(1)).toBeGreaterThan(spout(0.4) * 1.8)
  })

  it('channel (P8): Thunder Storm hits a random enemy cell three times 10 ticks apart and the user waits meanwhile', () => {
    const storm = def({ id: 'probe', type: 'electric', shape: { kind: 'random-cell' }, power: 110, channel: { hits: 3, interval: 10 } })
    const log = battle(withMoves([storm]))
    const ch = log.events.find(e => e.type === 'channel')!
    expect(ch).toMatchObject({ unit: 0, toTick: ch.tick + 20 })
    const strikes = uses(log, 'probe').filter(([e]) => e.tick >= ch.tick && e.tick <= ch.tick + 20).map(([e, i]) => [e.tick, (e as Extract<BattleEvent, { type: 'use-move' }>).cells!.length, hitsOf(log, i).length])
    expect(strikes).toEqual([[ch.tick, 1, 1], [ch.tick + 10, 1, 1], [ch.tick + 20, 1, 1]])
    // Nothing else from the user while it channels.
    expect(log.events.filter(e => e.unit === 0 && e.tick > ch.tick && e.tick < ch.tick + 20 && (e.type === 'move' || (e.type === 'use-move' && e.move !== 'probe')))).toEqual([])
    // Same seed, same storm.
    expect(battle(withMoves([storm]))).toEqual(log)
  })

  it('delay (P8): Future Sight marks cells now and hits whoever stands there 20 ticks later', () => {
    const log = battle(withMoves([def({ id: 'probe', shape: { kind: 'target-square', size: 3 }, delayTicks: 20 })]))
    const d = log.events.findIndex(e => e.type === 'delayed')
    const ev = log.events[d] as Extract<BattleEvent, { type: 'delayed' }>
    expect(ev.hitTick).toBe(ev.tick + 20)
    expect(log.events.filter(e => e.type === 'damage' && e.unit === 0 && e.tick === ev.tick)).toEqual([])
    const land = log.events.findIndex(e => e.tick === ev.hitTick)
    const pos = positions(log, land)
    const hit = log.events.filter(e => e.type === 'damage' && e.unit === 0 && e.tick === ev.hitTick) as Extract<BattleEvent, { type: 'damage' }>[]
    expect(hit.length).toBeGreaterThan(0)
    for (const h of hit) expect(at(ev.cells, pos[h.target]!)).toBe(true)
  })

  it('rush (P7): Extreme Speed reaches up to its range, lands next to the target and hits; pierce also hits on the way', () => {
    const log = battle(withMoves([def({ id: 'probe', type: 'normal', class: 'physical', shape: { kind: 'single' }, range: 4, rush: { pierce: false, to: 'target' } })], 'mewtwo'))
    const first = log.events.findIndex(e => e.type === 'dash')
    expect(first).toBeGreaterThan(-1)
    const dash = log.events[first] as Extract<BattleEvent, { type: 'dash' }>
    expect(Math.max(Math.abs(dash.to.x - dash.from.x), Math.abs(dash.to.y - dash.from.y))).toBeLessThanOrEqual(4)
    const pierce = battle(withMoves([def({ id: 'probe', type: 'dragon', class: 'physical', shape: { kind: 'single' }, range: 'inf', rush: { pierce: true, to: 'target' } })], 'mewtwo'))
    const [, i] = uses(pierce, 'probe')[0]!
    expect(hitsOf(pierce, i).length).toBeGreaterThanOrEqual(1)
  })

  it('vanish (P7): Shadow Force hides the user (no one hits it), then it reappears next to its target and strikes', () => {
    const log = battle(withMoves([def({ id: 'probe', type: 'ghost', class: 'physical', shape: { kind: 'single' }, vanishTicks: 10 })], 'mewtwo'))
    const v = log.events.find(e => e.type === 'status' && e.kind === 'vanish') as Extract<BattleEvent, { type: 'status' }>
    expect(v.untilTick).toBe(v.tick + 10)
    expect(log.events.filter(e => e.type === 'damage' && e.target === 0 && e.tick > v.tick && e.tick < v.untilTick)).toEqual([])
    expect(log.events.some(e => e.type === 'status-end' && e.tick === v.untilTick)).toBe(true)
    expect(log.events.some(e => e.type === 'damage' && e.unit === 0 && e.tick === v.untilTick)).toBe(true)
  })

  it('10:10 with legend moves on both sides stays under 50 ms and is deterministic', () => {
    const pack: ContentPack = {
      ...base,
      legendMoves: {
        mewtwo: [def({ id: 'p1', shape: { kind: 'multi-target', count: 2 }, power: 100 }), def({ id: 'p2', shape: { kind: 'line', pierce: 3 }, power: 120, channel: { hits: 10, interval: 1 } })],
        kyogre: [def({ id: 'p3', type: 'water', shape: { kind: 'front-rect', length: 3, width: 6 }, power: 110, range: null }), def({ id: 'p4', type: 'water', shape: { kind: 'multi-target', count: 4 }, power: 150, hpPower: 150 })],
      },
    }
    const team = (sx: number, sp: string) => Array.from({ length: 10 }, (_, i) => unit(pack, `${sp}${i}`, i < 2 ? sp : 'snorlax', sx + (i % 3), (i * 3) % 8, 60))
    const setup: BattleSetup = { kind: 'war', attacker: side(team(0, 'mewtwo')), defender: side(team(9, 'kyogre')) }
    simulateBattle(setup, createRng(2), pack)
    const t0 = performance.now()
    const runs = 10
    let log: BattleLog | null = null
    for (let i = 0; i < runs; i++) log = simulateBattle(setup, createRng(2), pack).log
    expect((performance.now() - t0) / runs).toBeLessThan(50)
    expect(simulateBattle(setup, createRng(2), pack).log).toEqual(log)
  })
})

describe('legend move states (phase 12 L4)', () => {
  type Ev<T extends BattleEvent['type']> = Extract<BattleEvent, { type: T }>
  it('stun (P3): everyone hit does nothing until it wears off, then the state ends with a status-end', () => {
    const log = battle(withMoves([def({ id: 'probe', type: 'dark', class: 'status', power: null, shape: { kind: 'all-enemies' }, stun: { ticks: 5 } })]))
    const st = log.events.filter(e => e.type === 'status' && e.kind === 'stun') as Ev<'status'>[]
    expect(st.length % 8).toBe(0)
    expect(st.length).toBeGreaterThan(0)
    for (const x of st.filter(y => y.untilTick < log.result.ticks)) {
      expect(x.untilTick).toBe(x.tick + 5)
      const acts = log.events.filter(e => (e.type === 'move' || e.type === 'use-move') && e.unit === x.target && e.tick > x.tick && e.tick < x.untilTick)
      expect(acts).toEqual([])
      expect(log.events.some(e => e.type === 'status-end' && e.target === x.target && e.kind === 'stun' && e.tick === x.untilTick)).toBe(true)
    }
  })

  it('taunt (P6): enemies hit go only for the taunter while it lasts', () => {
    const pack: ContentPack = { ...base, legendMoves: { mewtwo: [def({ id: 'probe', type: 'rock', class: 'status', power: null, shape: { kind: 'all-enemies' }, taunt: { ticks: 200 }, statuses: [{ kind: 'buff', stat: 'taken', value: -0.5, ticks: 200, to: 'self' }] })] } }
    const foes = Array.from({ length: 4 }, (_, i) => ({ ...unit(pack, `f${i}`, 'snorlax', 9 + (i % 3), i * 2, 60), role: 'assault' as const }))
    const setup: BattleSetup = { kind: 'war', attacker: side([unit(pack, 'm', 'mewtwo', 2, 3), unit(pack, 'b', 'blissey', 1, 6)]), defender: side(foes) }
    const log = simulateBattle(setup, createRng(3), pack).log
    const t = log.events.find(e => e.type === 'status' && e.kind === 'taunt') as Ev<'status'>
    const later = log.events.filter(e => e.type === 'use-move' && e.unit >= 2 && e.tick > t.tick && e.tick < t.untilTick) as Ev<'use-move'>[]
    expect(later.length).toBeGreaterThan(0)
    // While the taunter stands (a fainted taunter frees them).
    const down = log.events.find(e => e.type === 'faint' && e.unit === 0)?.tick ?? Infinity
    const during = later.filter(e => e.tick < down)
    expect(during.length).toBeGreaterThan(0)
    expect(during.every(e => e.target === 0)).toBe(true)
  })

  it('buff and debuff (P5) change damage, and a second one refreshes instead of stacking', () => {
    const hit = (statuses: LegendMoveDef['statuses']) => {
      const log = battle(withMoves([def({ id: 'probe', shape: { kind: 'single' }, power: 80, statuses, cooldownTicks: 30 })]), { foes: 1 })
      const dmg = log.events.filter(e => e.type === 'damage' && e.unit === 0) as Ev<'damage'>[]
      return { first: dmg[0]!.amount, second: dmg[1]!.amount, log }
    }
    const none = hit([])
    const weaken = hit([{ kind: 'debuff', stat: 'taken', value: 0.5, ticks: 100, to: 'hits' }])
    expect(weaken.first).toBe(none.first) // damage lands before the state
    expect(weaken.second).toBeGreaterThan(none.second * 1.3)
    const statuses = (weaken.log.events.filter(e => e.type === 'status') as Ev<'status'>[]).filter(e => e.target === 1)
    expect(statuses.length).toBeGreaterThan(1)
    // Refreshed, never stacked: the damage multiplier stays at +50% (second ≈ third).
    const dmg = weaken.log.events.filter(e => e.type === 'damage' && e.unit === 0) as Ev<'damage'>[]
    if (dmg[2]) expect(dmg[2].amount).toBeLessThan(dmg[1]!.amount * 1.3)
  })

  it('heal (P4): Roost restores 25% of max HP when the user has lost enough', () => {
    const pack = withMoves([def({ id: 'probe', type: 'flying', class: 'status', power: null, shape: { kind: 'single' }, range: null, heal: { percent: 0.25, to: 'self' } }), def({ id: 'hit', shape: { kind: 'single' }, power: 60 })])
    const log = battle(pack, { hpShare: 0.3 })
    const h = log.events.find(e => e.type === 'heal') as Ev<'heal'>
    const max = log.units[0]!.maxHp
    expect(h).toMatchObject({ unit: 0, target: 0 })
    expect(h.amount).toBe(Math.min(Math.round(max * 0.25), max - (h.hpAfter - h.amount)))
    // Not wasted on a healthy user.
    expect(battle(pack, { hpShare: 1 }).events.slice(0, 40).some(e => e.type === 'heal')).toBe(false)
  })

  it('order within a tick is fixed: states end first, then within a move damage → stun → taunt → buffs → heal', () => {
    const move = def({ id: 'probe', shape: { kind: 'all-enemies' }, power: 40, stun: { ticks: 3 }, taunt: { ticks: 3 }, statuses: [{ kind: 'debuff', stat: 'dealt', value: -0.2, ticks: 3, to: 'hits' }, { kind: 'buff', stat: 'dealt', value: 0.5, ticks: 3, to: 'self' }], heal: { percent: 0.1, to: 'self' }, cooldownTicks: 3 })
    const log = battle(withMoves([move]), { hpShare: 0.5 })
    const ticks = [...new Set((log.events.filter(e => e.type === 'use-move' && e.unit === 0) as Ev<'use-move'>[]).map(e => e.tick))]
    expect(ticks.length).toBeGreaterThan(1)
    for (const t of ticks) {
      const kinds = log.events.filter(e => e.tick === t && (e.unit === 0 || e.type === 'status-end')).map(e => (e.type === 'status' ? `status:${e.kind}${e.target === 0 ? ':self' : ''}` : e.type))
      const first = kinds.indexOf('use-move')
      // States that ran out at this tick are announced before anyone acts.
      expect(kinds.slice(first).includes('status-end')).toBe(false)
      const order = kinds.slice(first).filter((k, i, a) => a.indexOf(k) === i)
      const want = ['use-move', 'damage', 'status:stun', 'status:taunt', 'status:debuff', 'status:buff:self', 'heal']
      expect(order.filter(k => want.includes(k))).toEqual(want.filter(k => order.includes(k)))
    }
    expect(battle(withMoves([move]), { hpShare: 0.5 })).toEqual(log)
  })
})

describe('every legend with its real signature moves (phase 12 L5, content/legend-moves.json)', () => {
  const team = (pack: ContentPack, sx: number, lead: string | null) => Array.from({ length: 10 }, (_, i) => unit(pack, `${sx}-${i}`, i === 0 && lead ? lead : 'snorlax', sx + (i % 3), (i * 3) % 8, 55))
  const assault = (us: BattleUnitSetup[]) => us.map(u => ({ ...u, role: 'assault' as const }))
  const fight = (lead: string, seed = 1) => simulateBattle({ kind: 'war', attacker: side(assault(team(base, 0, lead))), defender: side(assault(team(base, 9, null))) }, createRng(seed), base).log

  it('each of the 24 uses its signature moves in a 10:10 war, deterministically and under 50 ms', () => {
    expect(Object.keys(base.legendMoves)).toHaveLength(24)
    for (const sp of Object.keys(base.legendMoves)) {
      // Best of three: one run can be slowed by coverage instrumentation or a busy machine.
      let ms = Infinity
      let log = fight(sp)
      for (let k = 0; k < 3; k++) {
        const t0 = performance.now()
        log = fight(sp)
        ms = Math.min(ms, performance.now() - t0)
      }
      expect(ms, sp).toBeLessThan(50)
      const own = base.legendMoves[sp]!.filter(m => !('ref' in m)).map(m => (m as LegendMoveDef).id)
      const used = new Set(log.events.filter(e => e.type === 'use-move' && e.unit === 0).map(e => (e as Extract<BattleEvent, { type: 'use-move' }>).move))
      expect(own.some(id => used.has(id)), `${sp} used ${[...used].join(',')}`).toBe(true)
      expect(fight(sp)).toEqual(log)
    }
  })

  it('Entei rushes in with Extreme Speed first, then uses Raging Fury', () => {
    const log = fight('entei')
    const mine = log.events.filter(e => e.type === 'use-move' && e.unit === 0).map(e => (e as Extract<BattleEvent, { type: 'use-move' }>).move)
    expect(mine[0]).toBe('extreme-speed-pw')
    expect(mine).toContain('raging-fury-pw')
  })

  it('Regice\'s Glacial Guard stuns and taunts the enemies around it', () => {
    const log = fight('regice')
    const st = log.events.filter(e => e.type === 'status' && e.unit === 0) as Extract<BattleEvent, { type: 'status' }>[]
    expect(st.some(e => e.kind === 'stun' && e.untilTick === e.tick + 10)).toBe(true)
    expect(st.some(e => e.kind === 'taunt' && e.untilTick === e.tick + 50)).toBe(true)
  })
})

