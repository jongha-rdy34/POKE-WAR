import { describe, expect, it } from 'vitest'
import type { Faction } from '../../src/core/types.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { newGame } from '../../src/systems/index.ts'
import { bulkMoveCommands, byLevel, moveCommands, placeOf, swapCommands } from '../../src/ui/panels/Army.tsx'
import { issueCommand } from '../../src/systems/index.ts'
import type { GameState } from '../../src/core/types.ts'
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

describe('B1: a full squad takes a newcomer by swapping (playtest-4)', () => {
  const max = pack.balance.conquest.maxSquadSize
  const g0 = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
  const mons = Array.from({ length: max + 3 }, (_, i) => makePokemon(`m${i}`, 'charmander', 10, pack))
  const full = mons.slice(0, max).map(p => p.id)
  const game: GameState = { ...g0, factions: g0.factions.map(x => (x.id === 'kanto' ? { ...x, pokemon: mons, squads: [sq('q1', full), sq('q2', [`m${max}`])], training: [], trainingSince: {} } : x)) }
  const kanto = (s: GameState) => s.factions.find(x => x.id === 'kanto')!
  const apply = (s: GameState, cmds: ReturnType<typeof swapCommands>) => cmds.reduce((st, c) => { const n = issueCommand(st, c, pack); const last = n.log.at(-1); if (last?.type === 'command-rejected') throw new Error(last.reason); return n }, s)

  it('bench pokemon onto a member of a full squad: they swap', () => {
    const benchId = `m${max + 1}`
    const after = apply(game, swapCommands(kanto(game), benchId, 'm0', max))
    expect(kanto(after).squads.find(q => q.id === 'q1')!.pokemonIds).toContain(benchId)
    expect(kanto(after).squads.find(q => q.id === 'q1')!.pokemonIds).not.toContain('m0')
    expect(kanto(after).squads.find(q => q.id === 'q1')!.pokemonIds).toHaveLength(max)
  })

  it('member of another squad onto a full squad: the two squads trade (a one-member squad is kept)', () => {
    const after = apply(game, swapCommands(kanto(game), `m${max}`, 'm0', max))
    expect(kanto(after).squads.find(q => q.id === 'q2')!.pokemonIds).toEqual(['m0'])
    expect(kanto(after).squads.find(q => q.id === 'q1')!.pokemonIds).toContain(`m${max}`)
  })

  it('a squad with room simply takes the pokemon', () => {
    expect(swapCommands(kanto(game), `m${max + 1}`, `m${max}`, max)).toEqual(moveCommands(kanto(game), `m${max + 1}`, 'q2'))
  })
})

describe('bulk move and level order (playtest-5 I4)', () => {
  it('everyone leaves first (an emptied squad disbands), then the destination takes them in order', () => {
    expect(bulkMoveCommands(f, ['c', 'a', 'd'], 'q1')).toEqual([
      { type: 'set-training', faction: 'kanto', pokemonIds: [] },
      { type: 'disband-squad', faction: 'kanto', squadId: 'q2' },
      { type: 'set-squad', faction: 'kanto', squadId: 'q1', pokemonIds: ['a', 'b', 'c', 'd'] },
    ])
    expect(bulkMoveCommands(f, ['a', 'c'], 'new')).toEqual([
      { type: 'set-squad', faction: 'kanto', squadId: 'q1', pokemonIds: ['b'] },
      { type: 'disband-squad', faction: 'kanto', squadId: 'q2' },
      { type: 'form-squad', faction: 'kanto', pokemonIds: ['a', 'c'] },
    ])
    expect(bulkMoveCommands(f, ['a', 'b'], 'training').at(-1)).toEqual({ type: 'set-training', faction: 'kanto', pokemonIds: ['d', 'a', 'b'] })
    expect(bulkMoveCommands(f, ['a'], 'q1')).toEqual([])
  })

  it('level order puts the highest first, ties keep their order', () => {
    const g: Faction = { ...f, pokemon: [makePokemon('a', 'charmander', 5, pack), makePokemon('b', 'charmander', 20, pack), makePokemon('c', 'charmander', 5, pack)] }
    expect(byLevel(g, ['a', 'b', 'c'])).toEqual(['b', 'a', 'c'])
  })
})
