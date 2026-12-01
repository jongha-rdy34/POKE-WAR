import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { uiReducer, type UiState } from '../../src/ui/store.ts'

const reduce = uiReducer(parseContentPack(readContentDir('content')))

describe('ui store', () => {
  it('new game → 3 months → quit', () => {
    let s: UiState = { screen: 'new-game' }
    s = reduce(s, { type: 'start', options: { seed: 5, playerRegion: 'johto', playerTrainer: 'silver', gender: 'male', length: 24 } })
    for (let i = 0; i < 3; i++) s = reduce(s, { type: 'next-month' })
    expect(s.screen).toBe('map')
    if (s.screen === 'map') {
      expect(s.game.turn).toBe(3)
      expect(s.game.factions.find(f => f.controller === 'player')?.trainerId).toBe('silver')
    }
    expect(reduce(s, { type: 'quit' })).toEqual({ screen: 'new-game' })
  })
})

describe('ui store commands', () => {
  it('dispatches commands to the game', () => {
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 5, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 24 } })
    s = reduce(s, { type: 'command', command: { type: 'upgrade-building', faction: 'kanto', building: 'berry-farm' } })
    expect(s.screen === 'map' && s.game.factions.find(f => f.id === 'kanto')!.buildings['berry-farm']).toBe(1)
  })
})

describe('ui store: mock battle demo flow', () => {
  it('map → pre-battle → battle → result → map', () => {
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 8, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 24 } })
    s = reduce(s, { type: 'open-pre-battle' })
    expect(s.screen).toBe('pre-battle')
    if (s.screen !== 'pre-battle') return
    const kanto = s.game.factions.find(f => f.id === 'kanto')!
    const units = kanto.pokemon.map((p, i) => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 2, y: i } }))
    s = reduce(s, { type: 'start-mock-battle', units, tactic: 'aggressive' })
    expect(s.screen).toBe('battle')
    s = reduce(s, { type: 'battle-finished' })
    expect(s.screen).toBe('battle-result')
    if (s.screen === 'battle-result') expect(s.battle.log.units.filter(u => u.side === 'attacker')).toHaveLength(units.length)
    s = reduce(s, { type: 'back-to-map' })
    expect(s.screen).toBe('map')
  })

  it('a blocked mock battle stays on the pre-battle screen with the reason', () => {
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 8, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 24 } })
    s = reduce(s, { type: 'open-pre-battle' })
    s = reduce(s, { type: 'start-mock-battle', units: [], tactic: 'aggressive' })
    expect(s).toMatchObject({ screen: 'pre-battle', error: expect.stringMatching(/at least one/) })
  })
})
