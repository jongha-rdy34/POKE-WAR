import { describe, expect, it } from 'vitest'
import { serialize } from '../../src/core/serialize.ts'
import type { Difficulty, GameState } from '../../src/core/types.ts'
import { gainExp } from '../../src/systems/roster/evolution.ts'
import { makePokemon } from '../../src/systems/roster/pokemon.ts'
import { issueCommand, newGame } from '../../src/systems/index.ts'
import { loadGame } from '../../src/systems/save.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const start = (difficulty?: Difficulty): GameState => newGame({ seed: 3, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander', ...(difficulty ? { difficulty } : {}) }, pack)
const withMon = (s: GameState, faction: string): GameState => ({ ...s, factions: s.factions.map(f => (f.id === faction ? { ...f, pokemon: [makePokemon('m', 'charmander', 10, pack)], resources: { ...f.resources, 'rare-candy': 1 } } : f)) })
const exp = (s: GameState, faction: string) => s.factions.find(f => f.id === faction)!.pokemon.find(p => p.id === 'm')!.exp

describe('D1 AI difficulty', () => {
  it('new games default to normal and keep the chosen difficulty', () => {
    expect(start().difficulty).toBe('normal')
    expect(start('hard').difficulty).toBe('hard')
  })

  it('AI pokemon gain exp × aiExp[difficulty]; the player is never scaled', () => {
    const M = pack.balance.difficulty.aiExp
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const s = withMon(start(d), 'johto')
      expect(exp(gainExp(s, 'johto', 'm', 1000, pack, true), 'johto') - exp(s, 'johto')).toBe(Math.floor(1000 * M[d]))
      const p = withMon(start(d), 'kanto')
      expect(exp(gainExp(p, 'kanto', 'm', 1000, pack, true), 'kanto') - exp(p, 'kanto')).toBe(1000)
    }
  })

  it('rare candy follows the multiplier for the AI too', () => {
    const easy = withMon(start('easy'), 'johto')
    const hard = withMon(start('hard'), 'johto')
    const cmd = { type: 'use-rare-candy' as const, faction: 'johto', pokemonId: 'm' }
    expect(exp(issueCommand(hard, cmd, pack), 'johto')).toBeGreaterThan(exp(issueCommand(easy, cmd, pack), 'johto'))
  })

  it('v14 saves load as normal; pokemon in training start their catch-up now', () => {
    const s = { ...start(), turn: 5 }
    const raw = JSON.parse(serialize(s))
    raw.schemaVersion = 14
    delete raw.difficulty
    for (const f of raw.factions) { delete f.trainingSince; f.training = [] }
    const k = raw.factions.find((f: { id: string }) => f.id === 'kanto')
    k.squads = []
    k.training = [k.pokemon[0].id]
    k.buildings['training-ground'] = 1
    const loaded = loadGame(JSON.stringify(raw), pack)
    expect(loaded.schemaVersion).toBe(15)
    expect(loaded.difficulty).toBe('normal')
    expect(loaded.factions.find(f => f.id === 'kanto')!.trainingSince).toEqual({ [k.pokemon[0].id]: 5 })
  })
})
