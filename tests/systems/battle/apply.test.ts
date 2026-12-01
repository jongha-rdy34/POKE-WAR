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

describe('battleExp (SPEC-delta-exp-gender §1: every deployed pokemon, by enemies knocked out)', () => {
  const levelsGained = (o: { level: number; enemyLevel: number; kos: number; enemies: number; winner: 'attacker' | 'defender'; fainted?: boolean }) => {
    let s = withTeam(start(), team(o.level))
    s = applyBattleResult(s, log({ level: o.level, enemyLevel: o.enemyLevel, winner: o.winner, hpEnd: o.fainted ? 0 : 50, fainted: !!o.fainted, kos: o.kos, enemies: o.enemies }), sides, pack)
    return { m: mon(s, 'm').level - o.level, n: mon(s, 'n').level - o.level }
  }

  it('user example: 3 knocked out and lost ≈ +3 levels; all 8 knocked out and won ≈ +8 levels', () => {
    const lost = levelsGained({ level: 20, enemyLevel: 20, kos: 3, enemies: 8, winner: 'defender' })
    expect(Math.abs(lost.m - 3)).toBeLessThanOrEqual(1)
    const won = levelsGained({ level: 20, enemyLevel: 20, kos: 8, enemies: 8, winner: 'attacker' })
    expect(Math.abs(won.m - 8)).toBeLessThanOrEqual(1)
  })

  it('every deployed pokemon gets the same share, even without a knock-out or when fainted', () => {
    const g = levelsGained({ level: 20, enemyLevel: 20, kos: 2, enemies: 4, winner: 'attacker', fainted: true })
    expect(g.m).toBeGreaterThan(0)
    expect(g.n).toBe(g.m)
  })

  it('no knock-outs → no exp; win or loss does not change the amount', () => {
    const m = makePokemon('m', 'totodile', 20, pack)
    expect(battleExp(m, pack.species.totodile!, [], 'war', 0, pack)).toBe(0)
    expect(levelsGained({ level: 20, enemyLevel: 20, kos: 0, enemies: 2, winner: 'defender' }).m).toBe(0)
    expect(levelsGained({ level: 20, enemyLevel: 20, kos: 2, enemies: 2, winner: 'attacker' }).m)
      .toBe(levelsGained({ level: 20, enemyLevel: 20, kos: 2, enemies: 3, winner: 'defender' }).m)
  })

  it('weak enemies give less: 10+ levels below → ×floor, linear in between, never above ×1', () => {
    const m = makePokemon('m', 'totodile', 30, pack)
    const one = (lv: number) => battleExp(m, pack.species.totodile!, [lv], 'war', 0, pack)
    const next = expForLevel('medium-slow', 31) - expForLevel('medium-slow', 30)
    expect(one(30)).toBe(Math.round(X.perKnockOut * next))
    expect(one(40)).toBe(one(30))
    expect(one(20)).toBe(Math.round(X.perKnockOut * next * X.levelDiff.floor))
    expect(one(5)).toBe(one(20))
    expect(one(25)).toBeGreaterThan(one(20))
    expect(one(25)).toBeLessThan(one(30))
  })

  it('exp rate by game length (CX6): defaults 1.0, scales battle and training exp', async () => {
    const { expRate } = await import('../../../src/systems/battle/apply.ts')
    expect(X.expRateByLength).toEqual({ short: 1, standard: 1, long: 1 })
    const fast = structuredClone(pack)
    fast.balance.battle.exp.expRateByLength = { short: 2, standard: 1, long: 0.5 }
    expect([expRate(24, fast), expRate(36, fast), expRate('unlimited', fast)]).toEqual([2, 1, 0.5])
    const m = makePokemon('m', 'totodile', 30, pack)
    const base = battleExp(m, pack.species.totodile!, [30], 'war', 0, pack)
    expect(Math.abs(battleExp(m, pack.species.totodile!, [30], 'war', 0, fast, 0.5) - base / 2)).toBeLessThanOrEqual(1)
    // Training ground: a 24-month game with rate 2 gives twice the idle exp.
    const t = (content: typeof pack) => {
      const s = { ...withTeam(start(), [makePokemon('i', 'totodile', 20, pack)], { 'training-ground': 3 }), length: 24 as const }
      return mon(idleTraining(s, content), 'i').exp - mon(s, 'i').exp
    }
    expect(Math.abs(t(fast) - 2 * t(pack))).toBeLessThanOrEqual(1)
  })

  it('league battles give ×1.2', () => {
    const m = makePokemon('m', 'totodile', 30, pack)
    const war = battleExp(m, pack.species.totodile!, [30], 'war', 0, pack)
    expect(Math.abs(battleExp(m, pack.species.totodile!, [30], 'league', 0, pack) - war * X.kindMultiplier.league!)).toBeLessThanOrEqual(1)
  })

  it('level cap per battle: +8 below Lv30, +5 for Lv30–49, +3 from Lv50 (SPEC-delta-partner-moves §1)', () => {
    expect([X.lowLevelCap.levels, X.maxLevelsPerBattle, X.highLevelCap.levels]).toEqual([8, 5, 3])
    expect(levelsGained({ level: 10, enemyLevel: 60, kos: 12, enemies: 12, winner: 'attacker' }).m).toBe(8)
    expect(levelsGained({ level: 29, enemyLevel: 80, kos: 12, enemies: 12, winner: 'attacker' }).m).toBe(8)
    expect(levelsGained({ level: 30, enemyLevel: 80, kos: 12, enemies: 12, winner: 'attacker' }).m).toBe(5)
    expect(levelsGained({ level: 49, enemyLevel: 90, kos: 12, enemies: 12, winner: 'attacker' }).m).toBe(5)
    expect(levelsGained({ level: 50, enemyLevel: 90, kos: 12, enemies: 12, winner: 'attacker' }).m).toBe(3)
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
    const T = pack.balance.battle.tension
    expect(s.tension).toEqual({ battles: 1, fainted: 1, value: T.perBattle + T.perFainted })
    const m = applyBattleResult(withTeam(start(), team(20)), log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10, kind: 'mock' }), sides, pack)
    expect(m.tension).toEqual({ battles: 0, fainted: 0, value: 0 })
    // League battles (gyms, elite four, champion, special bosses) do not raise world tension (user decision).
    const l = applyBattleResult(withTeam(start(), team(20)), log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10, kind: 'league' }), sides, pack)
    expect(l.tension).toEqual({ battles: 0, fainted: 0, value: 0 })
  })

  it('pokemon that fought this month get no idle training exp', () => {
    let s = withTeam(start(), [...team(20), makePokemon('idle', 'totodile', 20, pack)], { 'training-ground': 3 })
    s = applyBattleResult(s, log({ level: 20, enemyLevel: 20, winner: 'attacker', hpEnd: 10 }), sides, pack)
    const before = johto(s).pokemon.map(p => p.exp)
    const after = johto(idleTraining(s, pack)).pokemon.map(p => p.exp)
    expect(after[0]).toBe(before[0])
    expect(after[1]).toBe(before[1]) // fought → no idle training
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
