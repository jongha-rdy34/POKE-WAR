import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack, type ContentPack } from '../../src/content/load.ts'
import type { GameState, PokemonInstance } from '../../src/core/types.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { gainExp, isFemale, levelEvolution, physicalBalance } from '../../src/systems/roster/evolution.ts'
import { addPokemon, makePokemon, pokemonVariant } from '../../src/systems/roster/pokemon.ts'
import { commandBlocker, newGame } from '../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const mon = (species: string, level: number, variant: number): PokemonInstance => makePokemon('x', species, level, pack, 0, variant)
const evolveAt = (species: string, level: number, variant: number) => levelEvolution(mon(species, level, variant), pack)

describe('hidden variant (review I4)', () => {
  it('is in [0, 1), deterministic per seed and id, and spread out', () => {
    const vs = Array.from({ length: 400 }, (_, n) => pokemonVariant(42, n + 1))
    expect(vs.every(v => v >= 0 && v < 1)).toBe(true)
    expect(pokemonVariant(42, 7)).toBe(pokemonVariant(42, 7))
    expect(pokemonVariant(43, 7)).not.toBe(pokemonVariant(42, 7))
    const low = vs.filter(v => v < 0.5).length
    expect(low).toBeGreaterThan(160)
    expect(low).toBeLessThan(240)
  })

  it('is set when a pokemon joins, without touching the game RNG', () => {
    const s = newGame({ seed: 5, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)
    const r = addPokemon(s, 'johto', 'tyrogue', 10, pack)
    const added = r.state.factions.find(f => f.id === 'johto')!.pokemon.at(-1)!
    expect(added.variant).toBe(pokemonVariant(s.seed, s.nextPokemonId))
    expect(r.state.rng).toEqual(s.rng)
  })
})

describe('branch level evolutions (review I4)', () => {
  it('tyrogue: Attack > / < / = Defense → hitmonlee / hitmonchan / hitmontop', () => {
    // Equal base stats with fixed IV/EV tie, so the variant splits the tie into thirds.
    expect(evolveAt('tyrogue', 20, 0.1)).toBe('hitmonlee')
    expect(evolveAt('tyrogue', 20, 0.5)).toBe('hitmonchan')
    expect(evolveAt('tyrogue', 20, 0.9)).toBe('hitmontop')
    expect(evolveAt('tyrogue', 19, 0.1)).toBeNull()
    // A real stat difference decides before the variant.
    const atk: ContentPack = structuredClone(pack)
    atk.species.tyrogue!.baseStats.attack = 60
    expect(physicalBalance(mon('tyrogue', 20, 0.9), atk)).toBe(1)
    expect(levelEvolution(mon('tyrogue', 20, 0.9), atk)).toBe('hitmonlee')
    const def: ContentPack = structuredClone(pack)
    def.species.tyrogue!.baseStats.defense = 60
    expect(levelEvolution(mon('tyrogue', 20, 0.1), def)).toBe('hitmonchan')
  })

  it('wurmple: variant < 0.5 → silcoon line, otherwise cascoon line', () => {
    expect(evolveAt('wurmple', 7, 0.2)).toBe('silcoon')
    expect(evolveAt('wurmple', 7, 0.7)).toBe('cascoon')
  })

  it('combee: only the 12.5% "female" share becomes vespiquen', () => {
    expect(isFemale(mon('combee', 21, 0.1), pack)).toBe(true)
    expect(evolveAt('combee', 21, 0.1)).toBe('vespiquen')
    expect(evolveAt('combee', 21, 0.2)).toBeNull()
    expect(evolveAt('combee', 21, 0.9)).toBeNull()
  })

  it('burmy: 50% wormadam (female) / mothim (male)', () => {
    expect(evolveAt('burmy', 20, 0.3)).toBe('wormadam')
    expect(evolveAt('burmy', 20, 0.6)).toBe('mothim')
  })

  it('gainExp follows the branch and both branches are reachable by ordinary play', () => {
    const s0 = newGame({ seed: 5, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)
    const results = new Set<string>()
    let s: GameState = s0
    for (let i = 0; i < 30; i++) {
      const r = addPokemon({ ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: [] } : f)) }, 'johto', 'tyrogue', 19, pack)
      const id = r.pokemonId!
      const after = gainExp(r.state, 'johto', id, expForLevel(pack.species.tyrogue!.growthRate, 21), pack, true)
      results.add(after.factions.find(f => f.id === 'johto')!.pokemon.find(p => p.id === id)!.species)
      s = { ...s, nextPokemonId: s.nextPokemonId + 1 }
    }
    expect([...results].sort()).toEqual(['hitmonchan', 'hitmonlee', 'hitmontop'])
  })

  it('gender-only stone evolutions: kirlia → gallade (male), snorunt → froslass (female)', () => {
    const withMon = (m: PokemonInstance): GameState => {
      const s = newGame({ seed: 5, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)
      return { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: [{ ...m, id: 'm' }], resources: { ...f.resources, 'evolution-stone': 3 } } : f)) }
    }
    const reason = (species: string, into: string, variant: number) => commandBlocker(withMon(mon(species, 30, variant)), { type: 'evolve', faction: 'johto', pokemonId: 'm', into }, pack)
    expect(reason('kirlia', 'gallade', 0.9)).toBeNull()
    expect(reason('kirlia', 'gallade', 0.1)).toMatch(/male/)
    expect(reason('snorunt', 'froslass', 0.1)).toBeNull()
    expect(reason('snorunt', 'froslass', 0.9)).toMatch(/female/)
  })

  it('ordinary single-link level evolutions are unchanged', () => {
    expect(evolveAt('bulbasaur', 16, 0.99)).toBe('ivysaur')
    expect(evolveAt('slowpoke', 37, 0.99)).toBe('slowbro')
  })
})
