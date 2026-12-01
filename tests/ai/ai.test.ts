import { describe, expect, it } from 'vitest'
import { playAiTurn } from '../../src/ai/index.ts'
import { newGame } from '../../src/systems/index.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const start = () => newGame({ seed: 4, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)

describe('placeholder AI', () => {
  it('resolves every AI encounter and leaves the player alone', () => {
    const s = playAiTurn(start(), pack)
    expect(s.encounters.filter(e => e.faction === 'johto')).toHaveLength(0)
    expect(s.encounters.filter(e => e.faction === 'kanto').length).toBeGreaterThan(0)
  })

  it('upgrades at most one building per month, training ground first when unlocked', () => {
    let s = start()
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, badges: 2, resources: { ...f.resources, pokedollar: 100000 } } : f)) }
    s = playAiTurn(s, pack)
    expect(s.factions.find(f => f.id === 'johto')!.buildings).toEqual({ 'training-ground': 1 })
  })

  it('league placeholder moves the army toward an open gym or challenges one', () => {
    const s = playAiTurn(start(), pack)
    expect(s.log.some(e => (e.type === 'army-moved' || e.type === 'gym-cleared' || e.type === 'league-challenge-failed') && e.faction === 'johto')).toBe(pack.leagues.johto !== undefined)
  })

  it('never spends below zero pokeballs', () => {
    let s = start()
    s = { ...s, factions: s.factions.map(f => (f.id === 'johto' ? { ...f, resources: { ...f.resources, pokeballs: 1 } } : f)) }
    s = playAiTurn(s, pack)
    expect(s.factions.find(f => f.id === 'johto')!.resources.pokeballs).toBe(0)
  })
})
