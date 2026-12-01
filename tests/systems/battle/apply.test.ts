import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { deserialize, serialize } from '../../../src/core/serialize.ts'
import type { BattleRole, GameState } from '../../../src/core/types.ts'
import { applyBattleResult, battleExp } from '../../../src/systems/battle/apply.ts'
import { mockBattleWithLog } from '../../../src/systems/battle/mock.ts'
import type { BattleLog } from '../../../src/systems/battle/types.ts'
import { expForLevel } from '../../../src/systems/roster/exp.ts'
import { makePokemon } from '../../../src/systems/roster/pokemon.ts'
import { idleTraining } from '../../../src/systems/roster/training.ts'
import { issueCommand, newGame } from '../../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const X = pack.balance.battle.exp
const start = (): GameState => newGame({ seed: 4, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)
const johto = (s: GameState) => s.factions.find(f => f.id === 'johto')!
const withTeam = (s: GameState, mons: ReturnType<typeof makePokemon>[], buildings: Record<string, number> = {}): GameState => ({
  ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: mons, buildings } : f)),
})

/**
 * A minimal log: johto units 'm' (unit 0) and 'n' (unit 1, never lands a KO) vs `enemies` NPC units.
 * Unit 0 knocks out the first `kos` enemies.
 */
function log(opts: { level: number; enemyLevel: number; winner: 'attacker' | 'defender'; hpEnd: number; fainted?: boolean; kind?: BattleLog['kind']; kos?: number; enemies?: number }): BattleLog {
  const enemies = opts.enemies ?? 1
  const kos = opts.kos ?? 1
  const ally = (unit: number, id: string, hpEnd: number, fainted: boolean) => ({ unit, side: 'attacker' as const, pokemonId: id, species: 'totodile', level: opts.level, maxHp: 100, hpStart: 100, hpEnd, start: { x: 0, y: unit }, fainted, withdrawn: false, moves: [] })
  const units = [
    ally(0, 'm', opts.hpEnd, !!opts.fainted),
    ally(1, 'n', 50, false),
    ...Array.from({ length: enemies }, (_, i) => ({ unit: 2 + i, side: 'defender' as const, pokemonId: `npc-${i}`, species: 'rattata', level: opts.enemyLevel, maxHp: 100, hpStart: 100, hpEnd: i < kos ? 0 : 40, start: { x: 11, y: i }, fainted: i < kos, withdrawn: false, moves: [] })),
  ]
  const events: BattleLog['events'] = []
  for (let i = 0; i < kos; i++) {
    events.push({ tick: 10 + i, type: 'damage', unit: 0, target: 2 + i, amount: 100, hpAfter: 0, effectiveness: 1 })
    events.push({ tick: 10 + i, type: 'faint', unit: 2 + i, by: 0 })
  }
  return { kind: opts.kind ?? 'war', grid: { width: 12, height: 8 }, ticksPerSecond: 10, events, units, result: { winner: opts.winner, reason: 'wipeout', ticks: 100 } }
}
const sides = { attacker: 'johto', defender: null } as const
const mon = (s: GameState, id = 'm') => johto(s).pokemon.find(p => p.id === id)!
const team = (level: number) => [makePokemon('m', 'totodile', level, pack), makePokemon('n', 'totodile', level, pack)]

describe('battleExp (SPEC-delta-balance-capture §1: knock-outs only)', () => {
  it('a unit that knocked nobody out gets no battle exp (participant share defaults to 0)', () => {
    let s = withTeam(start(), team(20))
    const before = mon(s, 'n').exp
    s = applyBattleResult(s, log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 50 }), sides, pack)
    expect(X.participantShare).toBe(0)
    expect(mon(s, 'n').exp).toBe(before)
    expect(mon(s, 'm').exp).toBeGreaterThan(before)
  })

  it('two knock-outs give more than one', () => {
    const m = makePokemon('m', 'totodile', 20, pack)
    const one = battleExp(m, pack.species.totodile!, [22], { won: true, fainted: false, kind: 'war' }, 0, pack)
    const two = battleExp(m, pack.species.totodile!, [22, 22], { won: true, fainted: false, kind: 'war' }, 0, pack)
    expect(two).toBeGreaterThan(one)
    expect(battleExp(m, pack.species.totodile!, [], { won: true, fainted: false, kind: 'war' }, 0, pack)).toBe(0)
  })

  it('catch-up only on victory (R1); a loss gives the base share × loss multiplier per knock-out', () => {
    const m = makePokemon('m', 'totodile', 10, pack)
    const win = battleExp(m, pack.species.totodile!, [30], { won: true, fainted: false, kind: 'war' }, 0, pack)
    const loss = battleExp(m, pack.species.totodile!, [30], { won: false, fainted: false, kind: 'war' }, 0, pack)
    const next = expForLevel('medium-slow', 11) - expForLevel('medium-slow', 10)
    expect(loss).toBe(Math.round(X.base * next * X.lossMultiplier))
    expect(win).toBeGreaterThan(loss * 2)
  })

  it('level cap per battle: +8 below Lv30, +5 from Lv30', () => {
    let low = withTeam(start(), team(10))
    low = applyBattleResult(low, log({ level: 10, enemyLevel: 60, winner: 'attacker', hpEnd: 50, kos: 3, enemies: 3 }), sides, pack)
    expect(mon(low).level).toBe(10 + X.lowLevelCap.levels)
    let high = withTeam(start(), team(30))
    high = applyBattleResult(high, log({ level: 30, enemyLevel: 80, winner: 'attacker', hpEnd: 50, kos: 3, enemies: 3 }), sides, pack)
    expect(mon(high).level).toBe(30 + X.maxLevelsPerBattle)
  })

  it('a loss against much stronger enemies stays small even with a knock-out', () => {
    let s = withTeam(start(), team(10))
    s = applyBattleResult(s, log({ level: 10, enemyLevel: 60, winner: 'defender', hpEnd: 0, fainted: true }), sides, pack)
    expect(mon(s).level).toBeLessThanOrEqual(11)
  })

  it('starting pokemon are Lv10 (SPEC-delta §1)', () => {
    expect(pack.balance.roster.starterLevel).toBe(10)
    expect(johto(start()).pokemon.every(p => p.level === 10)).toBe(true)
  })
})

describe('applyBattleResult', () => {
  it('keeps the HP left after battle and marks fainted pokemon', () => {
    let s = withTeam(start(), team(20))
    s = applyBattleResult(s, log({ level: 20, enemyLevel: 20, winner: 'defender', hpEnd: 0, fainted: true }), sides, pack)
    expect(mon(s)).toMatchObject({ hp: 0, faintedTurn: s.turn, lastBattleTurn: s.turn })
    let t = withTeam(start(), team(20))
    t = applyBattleResult(t, log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 17 }), sides, pack)
    expect(mon(t).hp).toBeGreaterThan(0)
    expect(mon(t).faintedTurn).toBeNull()
  })

  it('counts battles and fainted pokemon for world tension (not for mock battles)', () => {
    const s = applyBattleResult(withTeam(start(), team(20)), log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10 }), sides, pack)
    expect(s.tension).toEqual({ battles: 1, fainted: 1 })
    const m = applyBattleResult(withTeam(start(), team(20)), log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10, kind: 'mock' }), sides, pack)
    expect(m.tension).toEqual({ battles: 0, fainted: 0 })
  })

  it('pokemon that fought this month get no idle training exp', () => {
    let s = withTeam(start(), [...team(20), makePokemon('idle', 'totodile', 20, pack)], { 'training-ground': 3 })
    s = applyBattleResult(s, log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10 }), sides, pack)
    const before = johto(s).pokemon.map(p => p.exp)
    const after = johto(idleTraining(s, pack)).pokemon.map(p => p.exp)
    expect(after[0]).toBe(before[0])
    expect(after[1]).toBe(before[1]) // fought (no KO) → still no idle training
    expect(after[2]).toBeGreaterThan(before[2]!)
  })
})

describe('mock battle command', () => {
  const cmdFor = (s: GameState) => ({
    type: 'mock-battle' as const, faction: 'johto', tactic: 'aggressive' as const,
    units: johto(s).pokemon.map((p, i) => ({ pokemonId: p.id, role: 'assault' as BattleRole, cell: { x: 0, y: i } })),
  })

  it('fights a sample army, then HP and exp are in the state and survive a save round trip', () => {
    const s = withTeam(start(), [makePokemon('a', 'totodile', 20, pack), makePokemon('b', 'gastly', 20, pack)])
    const { state, log: battleLog } = mockBattleWithLog(s, cmdFor(s), pack)
    expect(battleLog.units.filter(u => u.side === 'defender')).toHaveLength(2)
    const changed = johto(state).pokemon.some((p, i) => p.hp !== johto(s).pokemon[i]!.hp || p.exp !== johto(s).pokemon[i]!.exp)
    expect(changed).toBe(true)
    expect(state.log.some(e => e.type === 'battle-resolved')).toBe(true)
    expect(deserialize(serialize(state))).toEqual(state)
  })

  it('is deterministic and goes through issueCommand', () => {
    const s = withTeam(start(), [makePokemon('a', 'totodile', 20, pack)])
    expect(issueCommand(s, cmdFor(s), pack)).toEqual(issueCommand(s, cmdFor(s), pack))
    expect(mockBattleWithLog(s, cmdFor(s), pack).log).toEqual(mockBattleWithLog(s, cmdFor(s), pack).log)
  })

  it('rejects fainted pokemon, foreign pokemon, duplicates and bad cells', () => {
    const reason = (s: GameState, cmd: ReturnType<typeof cmdFor>) => { const e = issueCommand(s, cmd, pack).log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }
    const s = withTeam(start(), [{ ...makePokemon('a', 'totodile', 20, pack), hp: 0, faintedTurn: 0 }])
    expect(reason(s, cmdFor(s))).toMatch(/cannot battle/)
    const ok = withTeam(start(), [makePokemon('a', 'totodile', 20, pack)])
    expect(reason(ok, { ...cmdFor(ok), units: [{ pokemonId: 'zz', role: 'assault', cell: { x: 0, y: 0 } }] })).toMatch(/unknown pokemon/)
    expect(reason(ok, { ...cmdFor(ok), units: [...cmdFor(ok).units, { pokemonId: 'a', role: 'hold', cell: { x: 1, y: 0 } }] })).toMatch(/twice/)
    expect(reason(ok, { ...cmdFor(ok), units: [{ pokemonId: 'a', role: 'assault', cell: { x: 6, y: 0 } }] })).toMatch(/deploy/)
    expect(reason(ok, { ...cmdFor(ok), units: [] })).toMatch(/at least one/)
  })
})
