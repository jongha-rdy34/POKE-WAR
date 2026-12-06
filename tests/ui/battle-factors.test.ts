import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/core/rng.ts'
import { randomSetup, speciesPool } from '../../src/systems/battle/sample.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleLog } from '../../src/systems/battle/types.ts'
import { battleFactors, damageRanks, realDamage } from '../../src/ui/battle-factors.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()

describe('X2 battle factors (playtest-3 D5)', () => {
  it('real battles give at most three Korean lines, deterministic', () => {
    let rng = createRng(5)
    for (let i = 0; i < 10; i++) {
      const r = randomSetup(rng, pack, 'league', speciesPool(pack, 'any'), speciesPool(pack, 'any'))
      const out = simulateBattle(r.setup, r.rng, pack)
      rng = out.rng
      const lines = battleFactors(out.log, 'attacker', pack)
      expect(lines.length).toBeGreaterThan(0)
      expect(lines.length).toBeLessThanOrEqual(3)
      expect(battleFactors(out.log, 'attacker', pack)).toEqual(lines)
    }
  })

  it('names the striker, the wall and, when it matters, the type advantage', () => {
    const u = (unit: number, side: 'attacker' | 'defender', species: string, level = 30) => ({ unit, side, pokemonId: `p${unit}`, species, level, maxHp: 100, hpStart: 100, hpEnd: 50, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] })
    const log: BattleLog = {
      kind: 'league', grid: { width: 8, height: 6 }, ticksPerSecond: 10,
      units: [u(0, 'attacker', 'charizard'), u(1, 'attacker', 'rattata'), u(2, 'defender', 'chikorita'), u(3, 'defender', 'pidgey')],
      events: [
        { tick: 1, type: 'damage', unit: 0, target: 2, amount: 90, hpAfter: 10, effectiveness: 2 },
        { tick: 2, type: 'faint', unit: 2, by: 0 },
        { tick: 3, type: 'damage', unit: 1, target: 3, amount: 10, hpAfter: 90, effectiveness: 1 },
        { tick: 4, type: 'damage', unit: 3, target: 1, amount: 40, hpAfter: 60, effectiveness: 1 },
      ],
      result: { winner: 'attacker', reason: 'wipeout', ticks: 50 },
    }
    const lines = battleFactors(log, 'attacker', pack)
    expect(lines[0]).toBe('리자몽이(가) 1마리 격파, 아군 피해의 90%를 냈다')
    expect(lines[1]).toBe('꼬렛이(가) 받은 피해의 100%를 막아 냈다 (끝까지 버팀)')
    // Without the enemy hits, the type advantage makes the top three.
    const alone = battleFactors({ ...log, events: log.events.slice(0, 3) }, 'attacker', pack)
    expect(alone).toContain('상성 우위 공격이 아군 피해의 90%')
  })
})

describe('Codex #6-6: real HP removed, not overkill', () => {
  it('a 90-damage hit on a 1-HP target counts as 1', () => {
    const u = (unit: number, side: 'attacker' | 'defender', species: string, hpStart: number) => ({ unit, side, pokemonId: `p${unit}`, species, level: 30, maxHp: 100, hpStart, hpEnd: 0, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] })
    const log: BattleLog = {
      kind: 'league', grid: { width: 8, height: 6 }, ticksPerSecond: 10,
      units: [u(0, 'attacker', 'pikachu', 100), u(1, 'attacker', 'charizard', 100), u(2, 'defender', 'rattata', 1), u(3, 'defender', 'pidgey', 80)],
      events: [
        { tick: 1, type: 'damage', unit: 0, target: 2, amount: 90, hpAfter: 0, effectiveness: 1 },
        { tick: 2, type: 'damage', unit: 1, target: 3, amount: 50, hpAfter: 30, effectiveness: 1 },
      ],
      result: { winner: 'attacker', reason: 'wipeout', ticks: 20 },
    }
    const d = realDamage(log)
    expect(d.dealt.get(0)).toBe(1)
    expect(d.dealt.get(1)).toBe(50)
    expect(battleFactors(log, 'attacker', pack)[0]).toBe('리자몽이(가) 아군 피해의 98%를 냈다')
  })
})

describe('playtest-4 U5: damage top three', () => {
  it('ranks our side by real HP removed and lost', () => {
    const u = (unit: number, side: 'attacker' | 'defender', species: string, hpStart: number) => ({ unit, side, pokemonId: `p${unit}`, species, level: 30, maxHp: 100, hpStart, hpEnd: 0, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] })
    const log: BattleLog = {
      kind: 'league', grid: { width: 8, height: 6 }, ticksPerSecond: 10,
      units: [u(0, 'attacker', 'pikachu', 100), u(1, 'attacker', 'charizard', 100), u(2, 'defender', 'rattata', 1), u(3, 'defender', 'pidgey', 80)],
      events: [
        { tick: 1, type: 'damage', unit: 0, target: 2, amount: 90, hpAfter: 0, effectiveness: 1 },
        { tick: 2, type: 'damage', unit: 1, target: 3, amount: 50, hpAfter: 30, effectiveness: 1 },
        { tick: 3, type: 'damage', unit: 3, target: 0, amount: 20, hpAfter: 80, effectiveness: 1 },
      ],
      result: { winner: 'attacker', reason: 'wipeout', ticks: 20 },
    }
    expect(damageRanks(log, 'attacker', pack)).toEqual({ dealt: [{ name: '리자몽', hp: 50, share: 50 / 51 }, { name: '피카츄', hp: 1, share: 1 / 51 }], taken: [{ name: '피카츄', hp: 20, share: 1 }] })
  })
})

describe('phase 12 L6: heals and guards in the explanation', () => {
  it('counts HP healed and damage kept off by a "damage taken −50%" guard; real HP stays right after a heal', () => {
    const u = (unit: number, side: 'attacker' | 'defender', species: string) => ({ unit, side, pokemonId: `p${unit}`, species, level: 30, maxHp: 100, hpStart: 100, hpEnd: 0, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] })
    const log: BattleLog = {
      kind: 'league', grid: { width: 8, height: 6 }, ticksPerSecond: 10,
      units: [u(0, 'attacker', 'pikachu'), u(1, 'attacker', 'charizard'), u(2, 'defender', 'rattata')],
      events: [
        { tick: 1, type: 'damage', unit: 2, target: 1, amount: 60, hpAfter: 40, effectiveness: 1 },
        { tick: 2, type: 'heal', unit: 0, target: 1, amount: 30, hpAfter: 70 },
        { tick: 3, type: 'status', unit: 0, target: 1, kind: 'buff', value: -0.5, untilTick: 20 },
        { tick: 4, type: 'damage', unit: 2, target: 1, amount: 20, hpAfter: 50, effectiveness: 1 },
        { tick: 30, type: 'damage', unit: 2, target: 1, amount: 10, hpAfter: 40, effectiveness: 1 },
      ],
      result: { winner: 'defender', reason: 'time-limit', ticks: 40 },
    }
    const d = realDamage(log)
    expect(d.taken.get(1)).toBe(90) // 60 + 20 + 10, measured from the healed HP
    expect(d.healed.get(0)).toBe(30)
    expect(d.blocked.get(1)).toBe(20) // only the hit inside the guard: 20 taken, 20 kept off
    const lines = battleFactors(log, 'attacker', pack)
    expect(lines.some(l => l.includes('HP 30을(를) 회복'))).toBe(true)
  })
})

describe('Codex #9-3: guards and heals are counted once and credited right', () => {
  const u = (unit: number, side: 'attacker' | 'defender', species: string) => ({ unit, side, pokemonId: `p${unit}`, species, level: 30, maxHp: 200, hpStart: 200, hpEnd: 0, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] })
  const log = (events: BattleLog['events']): BattleLog => ({
    kind: 'league', grid: { width: 8, height: 6 }, ticksPerSecond: 10,
    units: [u(0, 'attacker', 'pikachu'), u(1, 'attacker', 'charizard'), u(2, 'defender', 'rattata'), u(3, 'attacker', 'pidgey')],
    events, result: { winner: 'defender', reason: 'time-limit', ticks: 40 },
  })

  it('an attack debuff on the one hit is not a guard; on the attacker it keeps damage off', () => {
    const own = realDamage(log([
      { tick: 1, type: 'status', unit: 2, target: 1, kind: 'debuff', value: -0.2, untilTick: 50 },
      { tick: 2, type: 'damage', unit: 2, target: 1, amount: 40, hpAfter: 160, effectiveness: 1 },
    ]))
    expect(own.blocked.get(1) ?? 0).toBe(0)
    const theirs = realDamage(log([
      { tick: 1, type: 'status', unit: 0, target: 2, kind: 'debuff', value: -0.2, untilTick: 50 },
      { tick: 2, type: 'damage', unit: 2, target: 1, amount: 40, hpAfter: 160, effectiveness: 1 },
    ]))
    expect(theirs.blocked.get(1)).toBe(10) // 40 dealt at ×0.8 → 50 without it
  })

  it('a refreshed guard counts once', () => {
    const d = realDamage(log([
      { tick: 1, type: 'status', unit: 0, target: 1, kind: 'buff', value: -0.2, untilTick: 50 },
      { tick: 2, type: 'status', unit: 0, target: 1, kind: 'buff', value: -0.2, untilTick: 60 },
      { tick: 3, type: 'damage', unit: 2, target: 1, amount: 60, hpAfter: 140, effectiveness: 1 },
    ]))
    expect(d.blocked.get(1)).toBe(15) // 60 at ×0.8 → 75
  })

  it('heals from two healers are not all credited to one', () => {
    const l = log([
      { tick: 1, type: 'damage', unit: 2, target: 1, amount: 100, hpAfter: 100, effectiveness: 1 },
      { tick: 2, type: 'heal', unit: 0, target: 1, amount: 30, hpAfter: 130 },
      { tick: 3, type: 'heal', unit: 3, target: 1, amount: 20, hpAfter: 150 },
    ])
    const line = battleFactors(l, 'attacker', pack).find(x => x.includes('회복'))!
    expect(line).not.toContain('피카츄이(가) 아군 HP 50') // the old text credited all 50 to one healer
    expect(line).toContain('30')
    expect(line).toContain('50')
  })
})
