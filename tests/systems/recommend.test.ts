import { describe, expect, it } from 'vitest'
import type { Faction } from '../../src/core/types.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { recommendSquad } from '../../src/systems/roster/recommend.ts'
import { newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const base = (): Faction => newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack).factions.find(f => f.id === 'kanto')!
const withMons = (mons: ReturnType<typeof makePokemon>[], patch: Partial<Faction> = {}): Faction => ({ ...base(), pokemon: mons, squads: [], training: [], ...patch })

describe('recommendSquad (playtest-2 UI A3)', () => {
  it('prefers levels but avoids stacking one type', () => {
    const f = withMons([makePokemon('f1', 'charmander', 30, pack), makePokemon('f2', 'charmander', 29, pack), makePokemon('w1', 'pikachu', 27, pack)])
    expect(recommendSquad(f, null, pack, 2)).toEqual(['f1', 'w1'])
    expect(recommendSquad(f, null, pack, 3)).toEqual(['f1', 'w1', 'f2'])
  })

  it('skips pokemon in other squads and in training, keeps its own', () => {
    const mons = [makePokemon('a', 'charmander', 40, pack), makePokemon('b', 'pikachu', 30, pack), makePokemon('c', 'chikorita', 20, pack)]
    const f = withMons(mons, { training: ['b'], squads: [{ id: 'q1', nodeId: 'pallet-town', pokemonIds: ['a'], movedTurn: null, challengedTurn: null, voyage: null }, { id: 'q2', nodeId: 'pallet-town', pokemonIds: ['c'], movedTurn: null, challengedTurn: null, voyage: null }] })
    expect(recommendSquad(f, 'q2', pack)).toEqual(['c'])
    expect(recommendSquad(f, 'q1', pack)).toEqual(['a'])
    expect(recommendSquad(f, null, pack)).toEqual([]) // a new squad: everything is taken
  })
})
