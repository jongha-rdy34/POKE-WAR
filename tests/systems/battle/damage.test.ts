import { describe, expect, it } from 'vitest'
import { battleMove } from '../../../src/content/moves.ts'
import { TYPES } from '../../../src/content/schema.ts'
import { createRng } from '../../../src/core/rng.ts'
import { computeDamage, damageRoll } from '../../../src/systems/battle/damage.ts'
import { effectiveness, TYPE_CHART } from '../../../src/systems/battle/type-chart.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'
import { miniPack } from '../../helpers.ts'

const pack = miniPack()

describe('type chart (current generation, fairy included)', () => {
  it('covers 18 × 18', () => {
    for (const a of TYPES) for (const d of TYPES) expect(typeof TYPE_CHART[a][d]).toBe('number')
  })
  it('single-type samples', () => {
    expect(effectiveness('fire', ['grass'])).toBe(2)
    expect(effectiveness('water', ['grass'])).toBe(0.5)
    expect(effectiveness('fairy', ['dragon'])).toBe(2)
    expect(effectiveness('steel', ['fairy'])).toBe(2)
  })
  it('dual types multiply: 4× and 0.25×', () => {
    expect(effectiveness('ice', ['dragon', 'ground'])).toBe(4)
    expect(effectiveness('rock', ['fire', 'flying'])).toBe(4)
    expect(effectiveness('grass', ['fire', 'flying'])).toBe(0.25)
  })
  it('immunities are 0', () => {
    expect(effectiveness('normal', ['ghost'])).toBe(0)
    expect(effectiveness('ground', ['flying'])).toBe(0)
    expect(effectiveness('electric', ['ground', 'water'])).toBe(0)
    expect(effectiveness('dragon', ['fairy'])).toBe(0)
    expect(effectiveness('psychic', ['dark'])).toBe(0)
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
  it('A: Lv50 charizard fire-blast → Lv50 chikorita (SpA 129 / SpD 85, STAB, 2×) = 192–226', () => {
    expect(hit('charizard', 50, 'fire-blast', 'chikorita', 50)).toEqual({ min: { amount: 192, effectiveness: 2 }, max: { amount: 226, effectiveness: 2 } })
  })
  it('B: Lv20 pikachu thunder-shock → Lv20 pidgey (31 / 25, STAB, 2×) = 30–35', () => {
    expect(hit('pikachu', 20, 'thunder-shock', 'pidgey', 20)).toEqual({ min: { amount: 30, effectiveness: 2 }, max: { amount: 35, effectiveness: 2 } })
  })
  it('C: Lv10 rattata tackle → Lv10 sentret with assault × aggressive (1.21) = 13–15', () => {
    expect(hit('rattata', 10, 'tackle', 'sentret', 10, 1.21)).toEqual({ min: { amount: 13, effectiveness: 1 }, max: { amount: 15, effectiveness: 1 } })
  })
  it('immune target takes 0; otherwise at least 1', () => {
    const ghostish = { ...pack.species.sentret!, types: ['ghost' as const] }
    const args = {
      level: 5, attackerTypes: pack.species.rattata!.types, attackerStats: computeStats(pack.species.rattata!, 5, pack.balance),
      defenderTypes: ghostish.types, defenderStats: computeStats(ghostish, 100, pack.balance),
      move: battleMove(pack.moves.tackle!, pack), modifier: 1, roll: 1,
    }
    expect(computeDamage(args)).toEqual({ amount: 0, effectiveness: 0 })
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
