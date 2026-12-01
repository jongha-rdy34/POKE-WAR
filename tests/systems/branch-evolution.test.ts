import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import type { GameState, PokemonGender, PokemonInstance } from '../../src/core/types.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { gainExp, levelEvolution } from '../../src/systems/roster/evolution.ts'
import { addPokemon, genderFor, makePokemon, pokemonVariant, seededGender } from '../../src/systems/roster/pokemon.ts'
import { commandBlocker, issueCommand, newGame } from '../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const mon = (species: string, level: number, variant: number, gender?: PokemonGender): PokemonInstance => makePokemon('x', species, level, pack, 0, variant, gender)
const evolveAt = (species: string, level: number, variant: number, gender?: PokemonGender) => levelEvolution(mon(species, level, variant, gender), pack)
const start = () => newGame({ seed: 5, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 36 }, pack)

describe('hidden variant', () => {
  it('is in [0, 1), deterministic per seed and id, and spread out', () => {
    const vs = Array.from({ length: 400 }, (_, n) => pokemonVariant(42, n + 1))
    expect(vs.every(v => v >= 0 && v < 1)).toBe(true)
    expect(pokemonVariant(42, 7)).toBe(pokemonVariant(42, 7))
    expect(pokemonVariant(43, 7)).not.toBe(pokemonVariant(42, 7))
    const low = vs.filter(v => v < 0.5).length
    expect(low).toBeGreaterThan(160)
    expect(low).toBeLessThan(240)
  })
})

describe('gender (SPEC-delta-exp-gender §2)', () => {
  it('follows the original ratio: genderless, all male, all female, 1:7', () => {
    expect(pack.species.magnemite!.genderRate).toBe(-1)
    expect(genderFor(-1, 0.1)).toBe('genderless')
    expect(genderFor(0, 0.01)).toBe('male')
    expect(genderFor(8, 0.99)).toBe('female')
    const combee = Array.from({ length: 800 }, (_, n) => seededGender(9, n, 'combee', pack))
    const females = combee.filter(g => g === 'female').length / combee.length
    expect(females).toBeGreaterThan(0.08)
    expect(females).toBeLessThan(0.17)
    expect(Array.from({ length: 50 }, (_, n) => seededGender(9, n, 'magnemite', pack)).every(g => g === 'genderless')).toBe(true)
  })

  it('is fixed from the seed when a pokemon joins, without touching the game RNG', () => {
    const s = start()
    const r = addPokemon(s, 'johto', 'combee', 10, pack)
    const added = r.state.factions.find(f => f.id === 'johto')!.pokemon.at(-1)!
    expect(added.gender).toBe(seededGender(s.seed, s.nextPokemonId, 'combee', pack))
    expect(added.variant).toBe(pokemonVariant(s.seed, s.nextPokemonId))
    expect(r.state.rng).toEqual(s.rng)
  })

  it('encounters show a gender and the captured pokemon keeps it', () => {
    let s = start()
    const e = s.encounters.find(x => x.faction === 'johto')!
    expect(['male', 'female', 'genderless']).toContain(e.gender)
    s = { ...s, encounters: s.encounters.map(x => (x.id === e.id ? { ...x, guaranteed: true } : x)) }
    s = issueCommand(s, { type: 'attempt-capture', faction: 'johto', encounterId: e.id }, pack)
    const caught = s.factions.find(f => f.id === 'johto')!.pokemon.at(-1)!
    expect(caught.species).toBe(e.species)
    expect(caught.gender).toBe(e.gender)
  })
})

describe('branch level evolutions', () => {
  it('tyrogue: random among hitmonlee / hitmonchan / hitmontop by variant thirds', () => {
    expect(evolveAt('tyrogue', 20, 0.1)).toBe('hitmonlee')
    expect(evolveAt('tyrogue', 20, 0.5)).toBe('hitmonchan')
    expect(evolveAt('tyrogue', 20, 0.9)).toBe('hitmontop')
    expect(evolveAt('tyrogue', 19, 0.1)).toBeNull()
  })

  it('wurmple: variant < 0.5 → silcoon line, otherwise cascoon line', () => {
    expect(evolveAt('wurmple', 7, 0.2)).toBe('silcoon')
    expect(evolveAt('wurmple', 7, 0.7)).toBe('cascoon')
  })

  it('combee: only females become vespiquen; burmy: female → wormadam, male → mothim', () => {
    expect(evolveAt('combee', 21, 0.9, 'female')).toBe('vespiquen')
    expect(evolveAt('combee', 21, 0.1, 'male')).toBeNull()
    expect(evolveAt('burmy', 20, 0.9, 'female')).toBe('wormadam')
    expect(evolveAt('burmy', 20, 0.1, 'male')).toBe('mothim')
  })

  it('gainExp follows the branch; all three tyrogue branches are reachable by ordinary play', () => {
    const results = new Set<string>()
    let s: GameState = start()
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
      const s = start()
      return { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, pokemon: [{ ...m, id: 'm' }], resources: { ...f.resources, 'evolution-stone': 3 } } : f)) }
    }
    const reason = (species: string, into: string, gender: PokemonGender) => commandBlocker(withMon(mon(species, 30, 0.5, gender)), { type: 'evolve', faction: 'johto', pokemonId: 'm', into }, pack)
    expect(reason('kirlia', 'gallade', 'male')).toBeNull()
    expect(reason('kirlia', 'gallade', 'female')).toMatch(/male/)
    expect(reason('snorunt', 'froslass', 'female')).toBeNull()
    expect(reason('snorunt', 'froslass', 'male')).toMatch(/female/)
  })

  describe('nincada → ninjask also gives shedinja (original rule)', () => {
    const run = (opts: { balls: number; fill?: boolean }) => {
      const r = addPokemon(start(), 'johto', 'nincada', 19, pack)
      const cap = pack.balance.roster.baseCap
      const s: GameState = { ...r.state, factions: r.state.factions.map(f => {
        if (f.id !== 'johto') return f
        const filler = opts.fill ? Array.from({ length: Math.max(0, cap - f.pokemon.length) }, (_, i) => ({ ...f.pokemon[0]!, id: `fill-${i}` })) : []
        return { ...f, pokemon: [...f.pokemon, ...filler], resources: { ...f.resources, pokeballs: opts.balls } }
      }) }
      const before = s.factions.find(f => f.id === 'johto')!
      const after = gainExp(s, 'johto', r.pokemonId!, expForLevel(pack.species.nincada!.growthRate, 20), pack, true)
      return { before, after: after.factions.find(f => f.id === 'johto')!, id: r.pokemonId! }
    }

    it('with room and a pokeball: ninjask plus a genderless shedinja at the same level, one ball spent', () => {
      const { before, after, id } = run({ balls: 2 })
      const nin = after.pokemon.find(p => p.id === id)!
      expect(nin.species).toBe('ninjask')
      const shed = after.pokemon.at(-1)!
      expect(shed).toMatchObject({ species: 'shedinja', level: nin.level, gender: 'genderless' })
      expect(after.pokemon).toHaveLength(before.pokemon.length + 1)
      expect(after.resources.pokeballs).toBe(1)
    })

    it('without a pokeball or without room: only ninjask', () => {
      for (const opts of [{ balls: 0 }, { balls: 3, fill: true }]) {
        const { before, after, id } = run(opts)
        expect(after.pokemon.find(p => p.id === id)!.species).toBe('ninjask')
        expect(after.pokemon.some(p => p.species === 'shedinja')).toBe(false)
        expect(after.resources.pokeballs).toBe(before.resources.pokeballs)
      }
    })
  })

  it('ordinary single-link level evolutions are unchanged', () => {
    expect(evolveAt('bulbasaur', 16, 0.99)).toBe('ivysaur')
    expect(evolveAt('slowpoke', 37, 0.99)).toBe('slowbro')
  })
})
