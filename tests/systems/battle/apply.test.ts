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

/** A minimal log: johto unit 0 (attacker) vs NPC unit 1 (defender). */
function log(opts: { level: number; enemyLevel: number; winner: 'attacker' | 'defender'; hpEnd: number; fainted?: boolean; kind?: BattleLog['kind'] }): BattleLog {
  return {
    kind: opts.kind ?? 'war', grid: { width: 12, height: 8 }, ticksPerSecond: 10, events: [],
    units: [
      { unit: 0, side: 'attacker', pokemonId: 'm', species: 'totodile', level: opts.level, maxHp: 100, hpStart: 100, hpEnd: opts.hpEnd, start: { x: 0, y: 0 }, fainted: !!opts.fainted, withdrawn: false, moves: [] },
      { unit: 1, side: 'defender', pokemonId: 'npc-1', species: 'rattata', level: opts.enemyLevel, maxHp: 100, hpStart: 100, hpEnd: 0, start: { x: 11, y: 0 }, fainted: true, withdrawn: false, moves: [] },
    ],
    result: { winner: opts.winner, reason: 'wipeout', ticks: 100 },
  }
}
const sides = { attacker: 'johto', defender: null } as const
const mon = (s: GameState) => johto(s).pokemon.find(p => p.id === 'm')!

describe('battleExp (SPEC-battle §10 with R1)', () => {
  it('win against a stronger side adds the catch-up term', () => {
    const m = makePokemon('m', 'totodile', 10, pack)
    const win = battleExp(m, pack.species.totodile!, 30, { won: true, fainted: false, kind: 'war' }, 0, pack)
    const loss = battleExp(m, pack.species.totodile!, 30, { won: false, fainted: false, kind: 'war' }, 0, pack)
    const next = expForLevel('medium-slow', 11) - expForLevel('medium-slow', 10)
    expect(loss).toBe(Math.round(X.base * next * X.lossMultiplier))
    expect(win).toBeGreaterThan(loss * 2)
  })

  it('R1: a low-level team losing to a high-level side grows at most maxLevelsPerBattle', () => {
    let s = withTeam(start(), [makePokemon('m', 'totodile', 5, pack)])
    s = applyBattleResult(s, log({ level: 5, enemyLevel: 60, winner: 'defender', hpEnd: 0, fainted: true }), sides, pack)
    expect(mon(s).level).toBeLessThanOrEqual(5 + X.maxLevelsPerBattle)
    expect(mon(s).level).toBeLessThanOrEqual(6) // loss: base share only
  })

  it('R1: even a win is capped at +maxLevelsPerBattle levels', () => {
    let s = withTeam(start(), [makePokemon('m', 'totodile', 5, pack)])
    s = applyBattleResult(s, log({ level: 5, enemyLevel: 60, winner: 'attacker', hpEnd: 50 }), sides, pack)
    expect(mon(s).level).toBe(5 + X.maxLevelsPerBattle)
  })
})

describe('applyBattleResult', () => {
  it('keeps the HP left after battle and marks fainted pokemon', () => {
    let s = withTeam(start(), [makePokemon('m', 'totodile', 20, pack)])
    s = applyBattleResult(s, log({ level: 20, enemyLevel: 20, winner: 'defender', hpEnd: 0, fainted: true }), sides, pack)
    expect(mon(s)).toMatchObject({ hp: 0, faintedTurn: s.turn, lastBattleTurn: s.turn })
    let t = withTeam(start(), [makePokemon('m', 'totodile', 20, pack)])
    t = applyBattleResult(t, log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 17 }), sides, pack)
    expect(mon(t).hp).toBeGreaterThan(0)
    expect(mon(t).faintedTurn).toBeNull()
  })

  it('counts battles and fainted pokemon for world tension (not for mock battles)', () => {
    const s = applyBattleResult(withTeam(start(), [makePokemon('m', 'totodile', 20, pack)]), log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10 }), sides, pack)
    expect(s.tension).toEqual({ battles: 1, fainted: 1 })
    const m = applyBattleResult(withTeam(start(), [makePokemon('m', 'totodile', 20, pack)]), log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10, kind: 'mock' }), sides, pack)
    expect(m.tension).toEqual({ battles: 0, fainted: 0 })
  })

  it('pokemon that fought this month get no idle training exp', () => {
    let s = withTeam(start(), [makePokemon('m', 'totodile', 20, pack), makePokemon('idle', 'totodile', 20, pack)], { 'training-ground': 3 })
    s = applyBattleResult(s, log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10 }), sides, pack)
    const before = johto(s).pokemon.map(p => p.exp)
    const after = johto(idleTraining(s, pack)).pokemon.map(p => p.exp)
    expect(after[0]).toBe(before[0])
    expect(after[1]).toBeGreaterThan(before[1]!)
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
