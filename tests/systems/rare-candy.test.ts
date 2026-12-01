import { describe, expect, it } from 'vitest'
import type { GameState } from '../../src/core/types.ts'
import { collectIncome } from '../../src/systems/economy/income.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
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
const use = (s: GameState, pokemonId = 'c') => issueCommand(s, { type: 'use-rare-candy', faction: 'kanto', pokemonId }, pack)

describe('rare candy (Kanto specialty = exp)', () => {
  it('one candy gives exactly the exp to the next level (no region bonus) and is consumed', () => {
    const s = use(start(2, 15))
    expect(kanto(s).pokemon[0]).toMatchObject({ level: 16, species: 'charmeleon', exp: expForLevel('medium-slow', 16) })
    expect(kanto(s).resources[R.rareCandyResource]).toBe(1)
  })

  it('is rejected without candies, for unknown pokemon and at level 100', () => {
    const reason = (s: GameState) => { const e = s.log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }
    expect(reason(use(start(0)))).toMatch(/rare candy/)
    expect(reason(use(start(1), 'zz'))).toMatch(/unknown pokemon/)
    expect(reason(use(start(1, 100)))).toMatch(/max level/)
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
