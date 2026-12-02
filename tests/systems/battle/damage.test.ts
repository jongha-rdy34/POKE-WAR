import { describe, expect, it } from 'vitest'
import { battleMove } from '../../../src/content/moves.ts'
import { TYPES } from '../../../src/content/schema.ts'
import { createRng } from '../../../src/core/rng.ts'
import { computeDamage, damageRoll } from '../../../src/systems/battle/damage.ts'
import { effectiveness, rawEffectiveness, TYPE_CHART } from '../../../src/systems/battle/type-chart.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'
import { miniPack } from '../../helpers.ts'

const pack = miniPack()

describe('type chart (current generation, fairy included)', () => {
  it('covers 18 × 18', () => {
    for (const a of TYPES) for (const d of TYPES) expect(typeof TYPE_CHART[a][d]).toBe('number')
  })
  it('original chart, single-type samples', () => {
    expect(rawEffectiveness('fire', ['grass'])).toBe(2)
    expect(rawEffectiveness('water', ['grass'])).toBe(0.5)
    expect(rawEffectiveness('fairy', ['dragon'])).toBe(2)
    expect(rawEffectiveness('steel', ['fairy'])).toBe(2)
  })
  it('original chart: dual types multiply (4× and 0.25×); immunities are 0', () => {
    expect(rawEffectiveness('ice', ['dragon', 'ground'])).toBe(4)
    expect(rawEffectiveness('rock', ['fire', 'flying'])).toBe(4)
    expect(rawEffectiveness('grass', ['fire', 'flying'])).toBe(0.25)
    expect(rawEffectiveness('normal', ['ghost'])).toBe(0)
    expect(rawEffectiveness('ground', ['flying'])).toBe(0)
    expect(rawEffectiveness('electric', ['ground', 'water'])).toBe(0)
    expect(rawEffectiveness('dragon', ['fairy'])).toBe(0)
    expect(rawEffectiveness('psychic', ['dark'])).toBe(0)
  })
  it('SPEC-delta-playtest1 R5: the game uses the compressed scale 2 / 1.5 / 1 / 0.75 / 0.5 / 0.25 (no immunity)', () => {
    expect(effectiveness('ice', ['dragon', 'ground'])).toBe(2)
    expect(effectiveness('fire', ['grass'])).toBe(1.5)
    expect(effectiveness('normal', ['normal'])).toBe(1)
    expect(effectiveness('water', ['grass'])).toBe(0.75)
    expect(effectiveness('grass', ['fire', 'flying'])).toBe(0.5)
    expect(effectiveness('normal', ['ghost'])).toBe(0.25)
    expect(effectiveness('electric', ['ground', 'water'])).toBe(0.25)
    // Every pair maps onto the table.
    const allowed = new Set([2, 1.5, 1, 0.75, 0.5, 0.25])
    for (const a of TYPES) for (const d of TYPES) for (const e of TYPES) expect(allowed.has(effectiveness(a, d === e ? [d] : [d, e]))).toBe(true)
  })
})

function hit(attacker: string, aLv: number, move: string, defender: string, dLv: number, modifier = 1) {
  const a = pack.species[attacker]!
  const d = pack.species[defender]!
  const args = {
    level: aLv, attackerTypes: a.types, attackerStats: computeStats(a, aLv, pack.balance),
    defenderTypes: d.types, defenderStats: computeStats(d, dLv, pack.balance),
    move: battleMove(pack.moves[move]!, pack), modifier,
  }
  return { min: computeDamage({ ...args, roll: 0.85 }), max: computeDamage({ ...args, roll: 1 }) }
}

describe('damage formula (hand-calculated reference cases)', () => {
  it('A: Lv50 charizard fire-blast → Lv50 chikorita (SpA 129 / SpD 85, STAB, super effective 1.5×) = 144–169', () => {
    expect(hit('charizard', 50, 'fire-blast', 'chikorita', 50)).toEqual({ min: { amount: 144, effectiveness: 1.5 }, max: { amount: 169, effectiveness: 1.5 } })
  })
  it('B: Lv20 pikachu thunder-shock → Lv20 pidgey (31 / 25, STAB, 1.5×) = 22–26', () => {
    expect(hit('pikachu', 20, 'thunder-shock', 'pidgey', 20)).toEqual({ min: { amount: 22, effectiveness: 1.5 }, max: { amount: 26, effectiveness: 1.5 } })
  })
  it('C: Lv10 rattata tackle → Lv10 sentret with assault × aggressive (1.21) = 13–15', () => {
    expect(hit('rattata', 10, 'tackle', 'sentret', 10, 1.21)).toEqual({ min: { amount: 13, effectiveness: 1 }, max: { amount: 15, effectiveness: 1 } })
  })
  it('a formerly immune target takes damage at 0.25×; at least 1', () => {
    const ghostish = { ...pack.species.sentret!, types: ['ghost' as const] }
    const args = {
      level: 5, attackerTypes: pack.species.rattata!.types, attackerStats: computeStats(pack.species.rattata!, 5, pack.balance),
      defenderTypes: ghostish.types, defenderStats: computeStats(ghostish, 100, pack.balance),
      move: battleMove(pack.moves.tackle!, pack), modifier: 1, roll: 1,
    }
    expect(computeDamage(args)).toMatchObject({ effectiveness: 0.25 })
    expect(computeDamage(args).amount).toBeGreaterThanOrEqual(1)
    expect(computeDamage({ ...args, defenderTypes: ['steel', 'rock'] }).amount).toBe(1)
  })
})

describe('damageRoll', () => {
  it('is in [0.85, 1] and deterministic', () => {
    let rng = createRng(5)
    for (let i = 0; i < 200; i++) {
      const r = damageRoll(rng)
      expect(r.value).toBeGreaterThanOrEqual(0.85)
      expect(r.value).toBeLessThanOrEqual(1)
      rng = r.rng
    }
    expect(damageRoll(createRng(9))).toEqual(damageRoll(createRng(9)))
  })
})
