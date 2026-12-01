import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { neededMoveIds, toMove } from '../../scripts/content-build/moves.ts'

describe('moves build', () => {
  it('toMove maps PokeAPI move facts', () => {
    const raw = JSON.parse(readFileSync('tests/fixtures/pokeapi/move-rock-slide.json', 'utf8'))
    expect(toMove(raw)).toEqual({
      id: 'rock-slide', name: { ko: '스톤샤워', en: 'Rock Slide' }, type: 'rock',
      damageClass: 'physical', power: 75, accuracy: 90, target: 'all-opponents',
    })
  })

  it('collects unique move ids from the type table and species overrides', () => {
    const table = {
      fire: { physical: [null, 'fire-punch', null] as [null, string, null], special: ['ember', 'flamethrower', 'fire-blast'] as [string, string, string] },
      flying: { physical: ['peck', null, null] as [string, null, null], special: ['gust', null, 'ember'] as [string, null, string] },
    }
    expect(neededMoveIds(table, { moves: {}, species: { mew: ['psychic'] } }))
      .toEqual(['ember', 'fire-blast', 'fire-punch', 'flamethrower', 'gust', 'peck', 'psychic'])
  })
})
