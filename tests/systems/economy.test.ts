import { describe, expect, it } from 'vitest'
import { createGame } from '../../src/core/create-game.ts'
import { advanceMonth as advanceTurn } from '../../src/systems/index.ts'
import type { GameState, PokemonInstance } from '../../src/core/types.ts'
import { collectIncome, nodeYield, payUpkeep, productionFactor } from '../../src/systems/economy/income.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const start = () => createGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36 }, pack)
const mon = (id: string): PokemonInstance => ({ id, species: 'pidgey', level: 5, exp: 0, hp: 10, faintedTurn: null, acquiredTurn: 0, lastBattleTurn: null, variant: 0, gender: 'male' })
const faction = (s: GameState, id: string) => s.factions.find(f => f.id === id)!

describe('nodeYield', () => {
  it('common resources from balance plus the specialty of the node region only', () => {
    const e = pack.balance.economy
    expect(nodeYield('pallet-town', pack)).toEqual({ ...e.nodeYield, 'rare-candy': e.specialtyPerNode })
    expect(nodeYield('new-bark-town', pack)).toEqual({ ...e.nodeYield, apricorn: e.specialtyPerNode })
  })
})

describe('collectIncome', () => {
  it('adds the yield of every owned node; specialty follows the node region', () => {
    let s = start()
    // Kanto conquers a Johto node: it now also produces apricorns.
    s = { ...s, nodes: s.nodes.map(n => (n.id === 'new-bark-town' ? { ...n, owner: 'kanto' } : n)) }
    const before = faction(s, 'kanto').resources
    const after = faction(collectIncome(s, pack), 'kanto').resources
    const y = pack.balance.economy.nodeYield
    expect(after.pokedollar! - before.pokedollar!).toBe(4 * y.pokedollar!)
    expect(after['rare-candy']! - before['rare-candy']!).toBe(3 * pack.balance.economy.specialtyPerNode)
    expect(after.apricorn! - before.apricorn!).toBe(1 * pack.balance.economy.specialtyPerNode)
  })

  it('logs an income event per faction', () => {
    const s = collectIncome(start(), pack)
    expect(s.log.filter(e => e.type === 'income')).toHaveLength(2)
  })

  it('stability below the threshold cuts production (hook)', () => {
    const e = pack.balance.economy.stability
    expect(productionFactor(e.start, pack.balance)).toBe(1)
    expect(productionFactor(e.lowThreshold - 1, pack.balance)).toBe(1 - e.lowPenalty)
  })
})

describe('payUpkeep', () => {
  it('charges berries per pokemon', () => {
    const s = start()
    const kanto = faction(s, 'kanto')
    const n = kanto.pokemon.length
    const after = faction(payUpkeep(s, pack), 'kanto')
    expect(kanto.resources.berries! - after.resources.berries!).toBe(n * pack.balance.economy.upkeep.berriesPerPokemon)
  })

  it('never goes negative and logs a shortage', () => {
    let s = start()
    s = {
      ...s,
      factions: s.factions.map(f => (f.id === 'kanto' ? { ...f, resources: { ...f.resources, berries: 1 }, pokemon: [mon('a'), mon('b'), mon('c')] } : f)),
    }
    const after = payUpkeep(s, pack)
    expect(faction(after, 'kanto').resources.berries).toBe(0)
    expect(after.log.at(-1)).toMatchObject({ type: 'berry-shortage', faction: 'kanto', missing: 3 * pack.balance.economy.upkeep.berriesPerPokemon - 1 })
  })
})

describe('turn integration', () => {
  it('resources never go negative over 36 turns', () => {
    let s = start()
    for (let i = 0; i < 36; i++) {
      s = advanceTurn(s, pack)
      for (const f of s.factions) for (const v of Object.values(f.resources)) expect(v).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('home node (SPEC-start-and-league §1)', () => {
  it('real content: buildings stand at the trainer start node, capital stays the region capital', async () => {
    const { readContentDir } = await import('../../scripts/lib/read-content.ts')
    const { parseContentPack } = await import('../../src/content/load.ts')
    const { newGame } = await import('../../src/systems/index.ts')
    const real = parseContentPack(readContentDir('content'))
    const s = newGame({ seed: 1, playerRegion: 'hoenn', playerTrainer: 'maxie', gender: 'male', length: 36 }, real)
    const hoenn = s.factions.find(f => f.id === 'hoenn')!
    expect(hoenn.homeNodeId).toBe('lavaridge-town')
    expect(real.capitals.hoenn).toBe('mauville-city')
  })
})
