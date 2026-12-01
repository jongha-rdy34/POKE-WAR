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
    expect(neededMoveIds({ fire: ['ember', 'flamethrower', 'fire-blast'], flying: ['gust', 'wing-attack', 'ember'] }, { moves: {}, species: { mew: ['psychic'] } }))
      .toEqual(['ember', 'fire-blast', 'flamethrower', 'gust', 'psychic', 'wing-attack'])
  })
})
