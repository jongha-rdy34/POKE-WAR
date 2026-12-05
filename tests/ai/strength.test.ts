import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { estimateBattle, expectedHits, predictBattle } from '../../src/ai/strength.ts'
import { battleMovesFor } from '../../src/content/moves.ts'
import type { BattleSetup, BattleUnitSetup } from '../../src/systems/battle/types.ts'
import { maxHp } from '../../src/systems/roster/stats.ts'
import { planFormation } from '../../src/systems/battle/formation.ts'

const pack = parseContentPack(readContentDir('content'))

function setup(att: [string, number][], def: [string, number][]): BattleSetup {
  const side = (team: [string, number][], s: 'attacker' | 'defender'): BattleUnitSetup[] => {
    const orders = planFormation(team.map(([sp], i) => ({ pokemonId: `${s}${i}`, species: sp })), s, 'war', pack)
    return orders.map((o, i) => ({ pokemonId: o.pokemonId, species: team[i]![0], level: team[i]![1], hp: maxHp(pack.species[team[i]![0]]!, team[i]![1], pack.balance), role: o.role, cell: o.cell }))
  }
  const mods = { damageDealt: 1, damageTaken: 1 }
  return { kind: 'war', attacker: { faction: 'a', commander: null, tactic: 'aggressive', modifiers: mods, units: side(att, 'attacker') }, defender: { faction: 'd', commander: null, tactic: 'defensive', modifiers: mods, units: side(def, 'defender') } }
}

describe('AI-2 strength estimate (A3)', () => {
  it('higher levels and type advantage raise the win chance; symmetric fights sit near the middle', () => {
    const even = estimateBattle(setup([['machamp', 50], ['snorlax', 50]], [['machamp', 50], ['snorlax', 50]]), pack).p
    const ahead = estimateBattle(setup([['machamp', 60], ['snorlax', 60]], [['machamp', 50], ['snorlax', 50]]), pack).p
    const behind = estimateBattle(setup([['machamp', 40], ['snorlax', 40]], [['machamp', 50], ['snorlax', 50]]), pack).p
    expect(even).toBeGreaterThan(0.3)
    expect(even).toBeLessThan(0.7)
    expect(ahead).toBeGreaterThan(0.8)
    expect(behind).toBeLessThan(0.2)
    // Both ranged, so the type matchup decides (R5 compressed scale: 1.5× vs 0.75×).
    const water = estimateBattle(setup([['blastoise', 50]], [['charizard', 50]]), pack).p
    const fire = estimateBattle(setup([['charizard', 50]], [['blastoise', 50]]), pack).p
    expect(water).toBeGreaterThan(fire)
  })

  it('a formerly immune pair still has a small chance (R5: 0× → 0.25×); an empty side loses', () => {
    const p = estimateBattle(setup([['rattata', 30]], [['misdreavus', 30]]), pack).p
    // Normal and ghost hit each other at 0.25× both ways, so the roles decide who is ahead
    // (X4 role effects); the point is that neither side is certain any more.
    expect(p).toBeGreaterThan(0)
    expect(p).toBeLessThan(1)
    expect(estimateBattle({ ...setup([['rattata', 30]], [['misdreavus', 30]]), attacker: { ...setup([], []).attacker, units: [] } }, pack).p).toBe(0)
  })

  it('mock refinement: only inside the band, uses budget, deterministic for a seed, never touches game RNG', () => {
    const s = setup([['machamp', 50], ['snorlax', 50]], [['machamp', 50], ['snorlax', 50]])
    const budget = { left: 1 }
    const a = predictBattle(s, pack, 99, budget)
    expect(a.mocked).toBe(true)
    expect(budget.left).toBe(0)
    expect(predictBattle(s, pack, 99, budget).mocked).toBe(false) // budget spent
    expect(predictBattle(s, pack, 99, { left: 1 })).toEqual(a)
    const lopsided = setup([['machamp', 80]], [['rattata', 10]])
    expect(predictBattle(lopsided, pack, 1, { left: 5 }).mocked).toBe(false)
  })
})

describe('legend moves in the estimate (phase 12 L6)', () => {
  it('a shaped move counts its expected hits; ordinary moves count one', () => {
    const [storm, bolt] = battleMovesFor(pack.species.zapdos!, pack)
    expect(expectedHits(bolt!, 10)).toBe(1)
    expect(expectedHits(storm!, 10)).toBe(3) // three channelled hits, one cell each
    const [purge, meteor] = battleMovesFor(pack.species.latios!, pack)
    expect(expectedHits(purge!, 1)).toBe(1)
    expect(expectedHits(purge!, 10)).toBeLessThanOrEqual(2)
    expect(expectedHits(meteor!, 10)).toBeGreaterThan(1)
  })

  it('a legend with signature moves raises its side\'s estimate; a legend fight is mocked even outside the band', () => {
    const team = [['zapdos', 50], ['snorlax', 50]] as [string, number][]
    const foe = [['snorlax', 50], ['snorlax', 50]] as [string, number][]
    const s = setup(team, foe)
    const plain = { ...pack, legendMoves: {} }
    expect(estimateBattle(s, pack).p).toBeGreaterThan(estimateBattle(s, plain).p)
    const lopsided = setup([['zapdos', 80]], [['rattata', 10]])
    expect(predictBattle(lopsided, pack, 1, { left: 5 }).mocked).toBe(true)
    expect(predictBattle(lopsided, plain, 1, { left: 5 }).mocked).toBe(false)
  })
})

