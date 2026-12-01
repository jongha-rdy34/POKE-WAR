import { describe, expect, it } from 'vitest'
import { movesForSpecies } from '../../src/content/moves.ts'
import type { GameState, PokemonInstance } from '../../src/core/types.ts'
import { expForLevel, levelForExp } from '../../src/systems/roster/exp.ts'
import { gainExp } from '../../src/systems/roster/evolution.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { maxHp } from '../../src/systems/roster/stats.ts'
import { issueCommand, newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const E = pack.balance.evolution
const start = () => newGame({ seed: 2, playerRegion: 'johto', playerTrainer: 'ethan', gender: 'male', length: 36, starterChoice: 'chikorita' }, pack)
const johto = (s: GameState) => s.factions.find(f => f.id === 'johto')!
function withMon(s: GameState, mon: PokemonInstance, resources: Record<string, number> = {}, buildings: Record<string, number> = {}): GameState {
  return {
    ...s,
    factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: [...f.pokemon, mon], resources: { ...f.resources, ...resources }, buildings: { ...f.buildings, ...buildings } } : f)),
  }
}
const mon = (s: GameState, id: string) => johto(s).pokemon.find(p => p.id === id)!

describe('exp curves', () => {
  it('match original totals (medium-slow Lv16/Lv36, medium Lv50, erratic Lv100, fluctuating Lv100)', () => {
    expect(expForLevel('medium-slow', 16)).toBe(2535)
    expect(expForLevel('medium-slow', 36)).toBe(40007)
    expect(expForLevel('medium-slow', 100)).toBe(1059860)
    expect(expForLevel('medium', 50)).toBe(125000)
    expect(expForLevel('slow-then-very-fast', 100)).toBe(600000)
    expect(expForLevel('fast-then-very-slow', 100)).toBe(1640000)
    expect(expForLevel('slow', 100)).toBe(1250000)
    expect(expForLevel('fast', 100)).toBe(800000)
  })

  it('levelForExp inverts expForLevel', () => {
    for (const lv of [1, 2, 15, 16, 35, 36, 99, 100]) expect(levelForExp('medium-slow', expForLevel('medium-slow', lv))).toBe(lv)
    expect(levelForExp('medium-slow', expForLevel('medium-slow', 16) - 1)).toBe(15)
  })
})

describe('level evolution', () => {
  it('charmander → charmeleon at 16 → charizard at 36, representative moves change', () => {
    let s = withMon(start(), makePokemon('c', 'charmander', 15, pack))
    expect(movesForSpecies(pack.species.charmander!, pack)).toEqual(['ember'])
    s = gainExp(s, 'johto', 'c', expForLevel('medium-slow', 16) - mon(s, 'c').exp, pack)
    expect(mon(s, 'c')).toMatchObject({ species: 'charmeleon', level: 16 })
    expect(movesForSpecies(pack.species[mon(s, 'c').species]!, pack)).toEqual(['flamethrower'])
    s = gainExp(s, 'johto', 'c', expForLevel('medium-slow', 36) - mon(s, 'c').exp, pack)
    expect(mon(s, 'c')).toMatchObject({ species: 'charizard', level: 36 })
    expect(movesForSpecies(pack.species.charizard!, pack)).toEqual(['fire-blast', 'air-slash'])
    expect(s.log.filter(e => e.type === 'evolved').map(e => e.type === 'evolved' && e.to)).toEqual(['charmeleon', 'charizard'])
  })

  it('a big exp gain can chain both evolutions', () => {
    let s = withMon(start(), makePokemon('c', 'charmander', 5, pack))
    s = gainExp(s, 'johto', 'c', expForLevel('medium-slow', 40), pack)
    expect(mon(s, 'c')).toMatchObject({ species: 'charizard', level: 40 })
  })

  it('keeps damage taken: HP grows by the max-HP increase; fainted stays at 0', () => {
    let s = withMon(start(), { ...makePokemon('c', 'charmander', 15, pack), hp: 10 })
    const before = maxHp(pack.species.charmander!, 15, pack.balance)
    s = gainExp(s, 'johto', 'c', expForLevel('medium-slow', 16) - mon(s, 'c').exp, pack)
    expect(mon(s, 'c').hp).toBe(10 + maxHp(pack.species.charmeleon!, 16, pack.balance) - before)
    let f = withMon(start(), { ...makePokemon('d', 'charmander', 15, pack), hp: 0 })
    f = gainExp(f, 'johto', 'd', 100000, pack)
    expect(mon(f, 'd').hp).toBe(0)
  })

  it('applies the region exp bonus (kanto trait in balance.regions)', () => {
    const kantoState = newGame({ seed: 2, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
    const id = kantoState.factions.find(f => f.id === 'kanto')!.pokemon[0]!.id
    const before = kantoState.factions.find(f => f.id === 'kanto')!.pokemon[0]!.exp
    const s = gainExp(kantoState, 'kanto', id, 100, pack)
    expect(s.factions.find(f => f.id === 'kanto')!.pokemon[0]!.exp - before).toBe(Math.floor(100 * (1 + pack.balance.regions.kanto!.expBonus!)))
  })
})

describe('evolve command (stone / trade)', () => {
  const evolve = (s: GameState, pokemonId: string, into: string) => issueCommand(s, { type: 'evolve', faction: 'johto', pokemonId, into }, pack)
  const reason = (s: GameState) => { const e = s.log.at(-1); return e?.type === 'command-rejected' ? e.reason : null }

  it('stone evolution uses one evolution stone', () => {
    let s = withMon(start(), makePokemon('p', 'pikachu', 20, pack), { [E.stoneResource]: 2 })
    s = evolve(s, 'p', 'raichu')
    expect(mon(s, 'p').species).toBe('raichu')
    expect(johto(s).resources[E.stoneResource]).toBe(1)
  })

  it('without a stone it uses the expensive pokedollar route', () => {
    let s = withMon(start(), makePokemon('p', 'pikachu', 20, pack), { [E.stoneResource]: 0, pokedollar: E.stoneAlternativePokedollar })
    s = evolve(s, 'p', 'raichu')
    expect(mon(s, 'p').species).toBe('raichu')
    expect(johto(s).resources.pokedollar).toBe(0)
  })

  it('is rejected with neither stone nor enough pokedollars', () => {
    const s = withMon(start(), makePokemon('p', 'pikachu', 20, pack), { [E.stoneResource]: 0, pokedollar: E.stoneAlternativePokedollar - 1 })
    expect(reason(evolve(s, 'p', 'raichu'))).toMatch(/stone/)
  })

  it('rejects level evolutions, wrong targets and unknown pokemon', () => {
    const s = withMon(start(), makePokemon('c', 'charmander', 10, pack))
    expect(reason(evolve(s, 'c', 'charmeleon'))).toMatch(/level/)
    expect(reason(evolve(s, 'c', 'raichu'))).toMatch(/cannot evolve/)
    expect(reason(evolve(s, 'zz', 'raichu'))).toMatch(/unknown pokemon/)
  })

  it('trade evolution needs the exchange building and pays its discounted cost', () => {
    const tradePack = {
      ...pack,
      species: {
        ...pack.species,
        pidgey: { ...pack.species.pidgey!, evolution: { ...pack.species.pidgey!.evolution, maxStage: 2 as const, to: [{ species: 'rattata', trigger: 'trade' as const }] } },
      },
    }
    const base = withMon(start(), makePokemon('t', 'pidgey', 20, tradePack), { pokedollar: 100000 })
    const cmd = { type: 'evolve' as const, faction: 'johto', pokemonId: 't', into: 'rattata' }
    const noBuilding = issueCommand(base, cmd, tradePack)
    expect(reason(noBuilding)).toMatch(/exchange/)
    const withExchange = withMon(start(), makePokemon('t', 'pidgey', 20, tradePack), { pokedollar: 100000 }, { exchange: 2 })
    const s = issueCommand(withExchange, cmd, tradePack)
    expect(mon(s, 't').species).toBe('rattata')
    const cost = Math.round(E.tradePokedollar * pack.balance.buildings.exchange!.effect[1]!)
    expect(johto(s).resources.pokedollar).toBe(100000 - cost)
  })
})
