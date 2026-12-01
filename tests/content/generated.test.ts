import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Species } from '../../src/content/schema.ts'

const species = Species.array().parse(JSON.parse(readFileSync('content/generated/species.json', 'utf8')))
const by = Object.fromEntries(species.map(s => [s.id, s]))

describe('generated species (gen 1–4)', () => {
  it('has 493 schema-valid species with unique ids and dex 1..493', () => {
    expect(species).toHaveLength(493)
    expect(new Set(species.map(s => s.id)).size).toBe(493)
    expect(species.map(s => s.dex)).toEqual(Array.from({ length: 493 }, (_, i) => i + 1))
  })

  it('samples: charmander line, eevee stones, korean names', () => {
    expect(by.charmander).toMatchObject({ name: { ko: '파이리' }, evolution: { to: [{ species: 'charmeleon', trigger: 'level', minLevel: 16 }] } })
    expect(by.charmeleon!.evolution.to).toEqual([{ species: 'charizard', trigger: 'level', minLevel: 36 }])
    expect(by.eevee!.evolution.to).toContainEqual({ species: 'vaporeon', trigger: 'stone', item: 'water-stone' })
    expect(by.kadabra!.evolution.to).toEqual([{ species: 'alakazam', trigger: 'trade' }])
    expect(by['nidoran-m']!.name.ko).toBe('니드런♂')
  })

  it('evolution references stay inside the pack', () => {
    for (const s of species) {
      for (const l of s.evolution.to) expect(by[l.species], `${s.id} → ${l.species}`).toBeDefined()
      if (s.evolution.from) expect(by[s.evolution.from]).toBeDefined()
    }
  })
})
