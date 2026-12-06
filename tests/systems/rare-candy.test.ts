import { describe, expect, it } from 'vitest'
import type { GameState } from '../../src/core/types.ts'
import { collectIncome } from '../../src/systems/economy/income.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { rareCandyMax, rareCandyPreview } from '../../src/systems/roster/evolution.ts'
import { issueCommand, newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const R = pack.balance.roster
const start = (candies: number, level = 10): GameState => {
  const s = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
  return {
    ...s,
    factions: s.factions.map(f => (f.id === 'kanto'
      ? { ...f, resources: { ...f.resources, [R.rareCandyResource]: candies }, pokemon: [makePokemon('c', 'charmander', level, pack)] }
      : f)),
  }
}
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const use = (s: GameState, pokemonId = 'c', count?: number) => issueCommand(s, { type: 'use-rare-candy', faction: 'kanto', pokemonId, ...(count === undefined ? {} : { count }) }, pack)
const reason = (s: GameState) => { const e = s.log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }

describe('rare candy (Kanto specialty = exp)', () => {
  it('one candy gives exactly the exp to the next level (no region bonus) and is consumed', () => {
    const s = use(start(2, 15))
    expect(kanto(s).pokemon[0]).toMatchObject({ level: 16, species: 'charmeleon', exp: expForLevel('medium-slow', 16) })
    expect(kanto(s).resources[R.rareCandyResource]).toBe(1)
  })

  it('is rejected without candies, for unknown pokemon and at level 100', () => {
    expect(reason(use(start(0)))).toMatch(/rare candy/)
    expect(reason(use(start(1), 'zz'))).toMatch(/unknown pokemon/)
    expect(reason(use(start(1, 100)))).toMatch(/max level/)
  })
})

describe('playtest-7 C4: several rare candies in one command', () => {
  it('N candies = N single uses (same state), evolution included', () => {
    const many = use(start(5, 14), 'c', 3)
    let one = start(5, 14)
    for (let i = 0; i < 3; i++) one = use(one)
    expect(kanto(many).pokemon).toEqual(kanto(one).pokemon)
    expect(kanto(many).pokemon[0]).toMatchObject({ level: 17, species: 'charmeleon' })
    expect(kanto(many).resources[R.rareCandyResource]).toBe(2)
    // one level-up event per level, one evolution event
    expect(many.log.filter(e => e.type === 'level-up')).toHaveLength(3)
    expect(many.log.filter(e => e.type === 'evolved')).toHaveLength(1)
  })

  it('is capped by the stock and by the levels left to 100', () => {
    expect(reason(use(start(2), 'c', 3))).toMatch(/not enough rare candy/)
    expect(reason(use(start(10, 98), 'c', 3))).toMatch(/above max level/)
    expect(reason(use(start(10), 'c', 0))).toMatch(/count/)
    expect(kanto(use(start(10, 98), 'c', 2)).pokemon[0]!.level).toBe(100)
  })

  it('rareCandyPreview: max usable, result level and species without changing the state', () => {
    const s = start(4, 14)
    expect(rareCandyMax(s, 'kanto', 'c', pack)).toBe(4)
    expect(rareCandyMax(start(10, 97), 'kanto', 'c', pack)).toBe(3)
    expect(rareCandyPreview(s, 'kanto', 'c', 2, pack)).toEqual({ level: 16, species: 'charmeleon' })
    expect(rareCandyPreview(s, 'kanto', 'c', 1, pack)).toEqual({ level: 15, species: 'charmander' })
    expect(kanto(s).pokemon[0]!.level).toBe(14)
  })
})

describe('specialty production is summed per faction before rounding down', () => {
  it('fractional specialtyPerNode still yields whole units over several nodes', () => {
    const p = { ...pack, balance: { ...pack.balance, economy: { ...pack.balance.economy, specialtyPerNode: 0.5 } } }
    const s = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, p)
    const before = kanto(s).resources['rare-candy']!
    expect(kanto(collectIncome(s, p)).resources['rare-candy']! - before).toBe(1) // 3 kanto nodes × 0.5 = 1.5 → 1
  })
})
