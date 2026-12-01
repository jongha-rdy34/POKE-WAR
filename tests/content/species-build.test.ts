import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyzeChain, idFromUrl, toSpecies } from '../../scripts/content-build/species.ts'
import { Species } from '../../src/content/schema.ts'

const fx = (name: string) => JSON.parse(readFileSync(`tests/fixtures/pokeapi/${name}.json`, 'utf8'))

describe('idFromUrl', () => {
  it('parses relative and absolute PokeAPI urls', () => {
    expect(idFromUrl('/api/v2/pokemon-species/25/')).toBe(25)
    expect(idFromUrl('https://pokeapi.co/api/v2/evolution-chain/67/')).toBe(67)
  })
})

describe('analyzeChain', () => {
  it('charmander line: stages and level triggers', () => {
    const chain = analyzeChain(fx('evolution-chain-2'), 493)
    expect(chain.charmander).toEqual({ stage: 1, maxStage: 3, from: null, to: [{ species: 'charmeleon', trigger: 'level', minLevel: 16 }] })
    expect(chain.charmeleon?.to).toEqual([{ species: 'charizard', trigger: 'level', minLevel: 36 }])
    expect(chain.charizard).toMatchObject({ stage: 3, maxStage: 3, from: 'charmeleon', to: [] })
  })

  it('eevee: stone evolutions preferred over location/level variants; gen>4 targets dropped', () => {
    const chain = analyzeChain(fx('evolution-chain-67'), 493)
    const to = Object.fromEntries(chain.eevee!.to.map(l => [l.species, l]))
    expect(to.vaporeon).toEqual({ species: 'vaporeon', trigger: 'stone', item: 'water-stone' })
    expect(to.leafeon).toEqual({ species: 'leafeon', trigger: 'stone', item: 'leaf-stone' })
    expect(to.espeon).toMatchObject({ trigger: 'other', conditions: { friendship: true, timeOfDay: 'day' } })
    expect(to.umbreon).toMatchObject({ trigger: 'other', conditions: { friendship: true, timeOfDay: 'night' } })
    expect(to.sylveon).toBeUndefined() // dex 700
    expect(chain.sylveon).toBeUndefined()
    expect(chain.eevee).toMatchObject({ stage: 1, maxStage: 2 })
  })

  it('pichu line: baby is stage 1, pikachu stage 2 with stone link to raichu', () => {
    const chain = analyzeChain(fx('evolution-chain-10'), 493)
    expect(chain.pichu).toMatchObject({ stage: 1, maxStage: 3 })
    expect(chain.pikachu).toMatchObject({ stage: 2, from: 'pichu' })
    expect(chain.pikachu!.to).toContainEqual({ species: 'raichu', trigger: 'stone', item: 'thunder-stone' })
  })

  it('tyrogue: level evolution with an extra condition keeps a detail', () => {
    const chain = analyzeChain(fx('evolution-chain-47'), 493)
    const lee = chain.tyrogue!.to.find(l => l.species === 'hitmonlee')!
    expect(lee).toMatchObject({ trigger: 'level', minLevel: 20 })
    expect(lee.detail).toBeTruthy()
  })
})

describe('analyzeChain: gen 1–4 mechanics win over later-game alternatives', () => {
  it('kadabra evolves by trade, not by the Legends-only linking cord', () => {
    const chain = analyzeChain(fx('evolution-chain-27'), 493)
    expect(chain.kadabra!.to).toEqual([{ species: 'alakazam', trigger: 'trade' }])
  })

  it('slowpoke: level 37 slowbro (not galarica cuff), slowking by trade with kings-rock', () => {
    const chain = analyzeChain(fx('evolution-chain-33'), 493)
    const to = Object.fromEntries(chain.slowpoke!.to.map(l => [l.species, l]))
    expect(to.slowbro).toMatchObject({ trigger: 'level', minLevel: 37 })
    expect(to.slowking).toEqual({ species: 'slowking', trigger: 'trade', item: 'kings-rock' })
  })

  it('happiny: oval stone is a held item → other with structured conditions', () => {
    const chain = analyzeChain(fx('evolution-chain-51'), 493)
    const link = chain.happiny!.to[0]!
    expect(link.trigger).toBe('other')
    expect(link.detail).toMatch(/oval-stone/)
    expect(link.conditions).toEqual({ heldItem: 'oval-stone', timeOfDay: 'day' })
  })

  it('chansey → blissey: friendship only', () => {
    const chain = analyzeChain(fx('evolution-chain-51'), 493)
    expect(chain.chansey!.to[0]).toMatchObject({ trigger: 'other', conditions: { friendship: true } })
  })

  it('phione and manaphy are unrelated roots (link without evolution details)', () => {
    const chain = analyzeChain(fx('evolution-chain-250'), 493)
    expect(chain.phione).toEqual({ stage: 1, maxStage: 1, from: null, to: [] })
    expect(chain.manaphy).toEqual({ stage: 1, maxStage: 1, from: null, to: [] })
  })
})

describe('toSpecies', () => {
  it('builds a schema-valid charizard', () => {
    const chain = analyzeChain(fx('evolution-chain-2'), 493)
    const s = toSpecies(fx('pokemon-species-6'), fx('pokemon-6'), chain)
    expect(Species.parse(s)).toEqual(s)
    expect(s).toMatchObject({
      id: 'charizard', dex: 6, name: { ko: '리자몽', en: 'Charizard' }, types: ['fire', 'flying'],
      baseStats: { hp: 78, attack: 84, defense: 78, spAttack: 109, spDefense: 85, speed: 100 },
      captureRate: 45, genderRate: 1, growthRate: 'medium-slow', evolution: { stage: 3, maxStage: 3, from: 'charmeleon' },
    })
    expect(s.sprites.front).toMatch(/sprites\/pokemon\/6\.png$/)
    expect(s.sprites.back).toMatch(/back\/6\.png$/)
    expect(s.sprites.frontShiny).toMatch(/shiny\/6\.png$/)
  })
})
