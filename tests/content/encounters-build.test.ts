import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { areaWeights, mergeNodeTable } from '../../scripts/content-build/encounters.ts'

const area = JSON.parse(readFileSync('tests/fixtures/pokeapi/location-area-185.json', 'utf8'))
const HGSS = ['heartgold', 'soulsilver']

describe('areaWeights', () => {
  const w = areaWeights(area, HGSS, 493)

  it('drops radio/swarm/dual-slot conditional encounters', () => {
    expect(w.plusle).toBeUndefined()
    expect(w.minun).toBeUndefined()
    expect(w.shinx).toBeUndefined()
  })

  it('keeps walk and headbutt encounters with level ranges', () => {
    expect(w.pidgey).toMatchObject({ minLevel: 2, maxLevel: 4 })
    expect(w.hoothoot).toMatchObject({ minLevel: 2, maxLevel: 5 })
    expect(w.exeggcute).toMatchObject({ minLevel: 2, maxLevel: 5 })
  })

  it('normalizes each version to 100 and averages versions (version exclusives get half)', () => {
    const total = Object.values(w).reduce((s, e) => s + e.weight, 0)
    expect(total).toBeCloseTo(100, 5)
    expect(w.hoothoot!.weight).toBeGreaterThan(w.pidgey!.weight)
    // pineco: 30 in both versions; ledyba: 30 in soulsilver only → roughly half.
    expect(w.pineco!.weight / w.ledyba!.weight).toBeGreaterThan(1.8)
    expect(w.pineco!.weight / w.ledyba!.weight).toBeLessThan(2.2)
  })

  it('drops bug-catching-contest encounters', () => {
    const d = (cond: string[]) => ({ chance: 10, min_level: 5, max_level: 5, method: { name: 'walk', url: '/api/v2/encounter-method/1/' }, condition_values: cond.map(name => ({ name, url: '' })) })
    const synthetic = {
      name: 'synthetic',
      pokemon_encounters: [
        { pokemon: { name: 'scyther', url: '/api/v2/pokemon/123/' }, version_details: [{ version: { name: 'heartgold', url: '' }, encounter_details: [d(['bug-catching-contest-yes'])] }] },
        { pokemon: { name: 'pidgey', url: '/api/v2/pokemon/16/' }, version_details: [{ version: { name: 'heartgold', url: '' }, encounter_details: [d(['bug-catching-contest-no'])] }] },
      ],
    }
    expect(Object.keys(areaWeights(synthetic, HGSS, 493))).toEqual(['pidgey'])
  })

  it('ignores versions outside the list', () => {
    expect(Object.keys(areaWeights(area, ['crystal'], 493))).toEqual([])
  })
})

describe('mergeNodeTable', () => {
  it('sums areas, adds manual entries, normalizes to 100 and sorts by weight', () => {
    const t = mergeNodeTable(
      [
        { a: { minLevel: 2, maxLevel: 3, weight: 60 }, b: { minLevel: 3, maxLevel: 4, weight: 40 } },
        { a: { minLevel: 5, maxLevel: 6, weight: 100 } },
      ],
      [{ species: 'c', minLevel: 10, maxLevel: 12, weight: 50 }],
    )
    expect(t.map(e => e.species)).toEqual(['a', 'c', 'b'])
    expect(t[0]).toMatchObject({ species: 'a', minLevel: 2, maxLevel: 6 })
    expect(t.reduce((s, e) => s + e.weight, 0)).toBeCloseTo(100, 0)
  })
})
