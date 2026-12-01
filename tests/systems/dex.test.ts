import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { serialize } from '../../src/core/serialize.ts'
import type { GameState } from '../../src/core/types.ts'
import { scoreOf } from '../../src/systems/conquest/victory.ts'
import { gainExp } from '../../src/systems/roster/evolution.ts'
import { expForLevel } from '../../src/systems/roster/exp.ts'
import { addPokemon } from '../../src/systems/roster/pokemon.ts'
import { issueCommand, newGame } from '../../src/systems/index.ts'
import { loadGame } from '../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))
const start = (): GameState => newGame({ seed: 4, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'bulbasaur' }, pack)
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!

describe('도감 (CX5)', () => {
  it('starts with the given starters', () => {
    expect(kanto(start()).dex).toEqual(['bulbasaur', 'pikachu-partner'])
  })

  it('records captures and every species an evolution passes through, and keeps them after release', () => {
    let s = start()
    const r = addPokemon(s, 'kanto', 'charmander', 15, pack)
    s = gainExp(r.state, 'kanto', r.pokemonId!, expForLevel(pack.species.charmander!.growthRate, 40), pack, true)
    expect(kanto(s).pokemon.find(p => p.id === r.pokemonId)!.species).toBe('charizard')
    expect(kanto(s).dex).toEqual(expect.arrayContaining(['charmander', 'charmeleon', 'charizard']))
    s = issueCommand(s, { type: 'release-pokemon', faction: 'kanto', pokemonId: r.pokemonId! }, pack)
    expect(kanto(s).pokemon.some(p => p.id === r.pokemonId)).toBe(false)
    expect(kanto(s).dex).toEqual(expect.arrayContaining(['charmander', 'charmeleon', 'charizard']))
    expect([...kanto(s).dex].sort()).toEqual(kanto(s).dex)
  })

  it('the final score counts the dex, not the current roster', () => {
    let s = start()
    const r = addPokemon(s, 'kanto', 'rattata', 5, pack)
    s = issueCommand(r.state, { type: 'release-pokemon', faction: 'kanto', pokemonId: r.pokemonId! }, pack)
    const S = pack.balance.conquest.score
    expect(scoreOf(s, 'kanto', pack)).toBe(s.nodes.filter(n => n.owner === 'kanto').length * S.perNode + 3 * S.perSpecies + 0 + kanto(s).stability.kanto!)
  })

  it('a v7 save gets a dex from the species it currently owns', () => {
    const s = start()
    const raw = JSON.parse(serialize(s)) as Record<string, unknown> & { factions: Record<string, unknown>[] }
    raw.schemaVersion = 7
    for (const f of raw.factions) delete f.dex
    expect(loadGame(JSON.stringify(raw), pack)).toEqual(s)
  })

  it('rejects a dex that misses an owned species or names an unknown one', () => {
    const raw = JSON.parse(serialize(start())) as { factions: { id: string; dex: string[] }[] }
    raw.factions.find(f => f.id === 'kanto')!.dex = ['missingno']
    expect(() => loadGame(JSON.stringify(raw), pack)).toThrow(/missingno|missing from the dex/)
  })
})
