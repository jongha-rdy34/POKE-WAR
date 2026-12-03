import { describe, expect, it } from 'vitest'
import type { Faction } from '../../src/core/types.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { newGame } from '../../src/systems/index.ts'
import { moveCommands, placeOf } from '../../src/ui/panels/Army.tsx'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const f0 = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack).factions.find(f => f.id === 'kanto')!
const sq = (id: string, ids: string[]) => ({ id, nodeId: 'pallet-town', pokemonIds: ids, movedTurn: null, challengedTurn: null, voyage: null })
const f: Faction = { ...f0, pokemon: ['a', 'b', 'c', 'd'].map(id => makePokemon(id, 'charmander', 10, pack)), squads: [sq('q1', ['a', 'b']), sq('q2', ['c'])], training: ['d'] }

describe('Army drag targets (playtest-2 A)', () => {
  it('knows where each pokemon is', () => {
    expect(['a', 'c', 'd'].map(id => placeOf(f, id))).toEqual(['q1', 'q2', 'training'])
    expect(placeOf({ ...f, training: [] }, 'd')).toBe('bench')
  })

  it('squad → other squad: leave first, then join', () => {
    expect(moveCommands(f, 'a', 'q2')).toEqual([
      { type: 'set-squad', faction: 'kanto', squadId: 'q1', pokemonIds: ['b'] },
      { type: 'set-squad', faction: 'kanto', squadId: 'q2', pokemonIds: ['c', 'a'] },
    ])
  })

  it('last member leaving disbands the squad; a new squad forms from one pokemon', () => {
    expect(moveCommands(f, 'c', 'new')).toEqual([
      { type: 'disband-squad', faction: 'kanto', squadId: 'q2' },
      { type: 'form-squad', faction: 'kanto', pokemonIds: ['c'] },
    ])
  })

  it('training in and out; no-op when already there', () => {
    expect(moveCommands(f, 'a', 'training')).toEqual([{ type: 'set-training', faction: 'kanto', pokemonIds: ['d', 'a'] }])
    expect(moveCommands(f, 'd', 'bench')).toEqual([{ type: 'set-training', faction: 'kanto', pokemonIds: [] }])
    expect(moveCommands(f, 'd', 'q1')).toEqual([
      { type: 'set-training', faction: 'kanto', pokemonIds: [] },
      { type: 'set-squad', faction: 'kanto', squadId: 'q1', pokemonIds: ['a', 'b', 'd'] },
    ])
    expect(moveCommands(f, 'a', 'q1')).toEqual([])
  })
})
