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
    s = reduce(s, { type: 'start-battle', units, tactic: 'aggressive' })
    expect(s.screen).toBe('battle')
    s = reduce(s, { type: 'battle-finished' })
    expect(s.screen).toBe('battle-result')
    if (s.screen === 'battle-result') expect(s.battle.logs[0]!.units.filter(u => u.side === 'attacker')).toHaveLength(units.length)
    s = reduce(s, { type: 'back-to-map' })
    expect(s.screen).toBe('map')
  })

  it('a blocked mock battle stays on the pre-battle screen with the reason', () => {
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 8, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 24 } })
    s = reduce(s, { type: 'open-pre-battle' })
    s = reduce(s, { type: 'start-battle', units: [], tactic: 'aggressive' })
    expect(s).toMatchObject({ screen: 'pre-battle', error: expect.stringMatching(/at least one/) })
  })
})

describe('ui store: league flow (L5)', () => {
  it('gym purpose opens pre-battle and a strong team returns to a result with a badge', async () => {
    const { makePokemon } = await import('../../src/systems/roster/pokemon.ts')
    const pack = parseContentPack(readContentDir('content'))
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 8, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 24 } })
    if (s.screen !== 'map') throw new Error('map')
    const strong = Array.from({ length: 6 }, (_, i) => makePokemon(`m${i}`, 'mewtwo', 90, pack))
    s = { ...s, game: { ...s.game, factions: s.game.factions.map(f => (f.id === 'kanto' ? { ...f, pokemon: strong, squads: [{ ...f.squads[0]!, nodeId: 'saffron-city', pokemonIds: strong.map(p => p.id) }] } : f)) } }
    const squadId = s.game.factions.find(f => f.id === 'kanto')!.squads[0]!.id
    s = reduce(s, { type: 'open-pre-battle', purpose: { kind: 'gym', gymId: 'saffron', squadId } })
    expect(s).toMatchObject({ screen: 'pre-battle', purpose: { kind: 'gym', gymId: 'saffron', squadId } })
    s = reduce(s, { type: 'start-battle', units: strong.map((p, i) => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 1, y: i } })), tactic: 'aggressive' })
    expect(s.screen).toBe('battle')
    s = reduce(s, { type: 'battle-finished' })
    expect(s.screen).toBe('battle-result')
    if (s.screen === 'battle-result') expect(s.game.factions.find(f => f.id === 'kanto')!.badges).toBe(1)
  })
})

describe('ui store: invasion flow (C4)', () => {
  const setup = async (node: string) => {
    const { makePokemon } = await import('../../src/systems/roster/pokemon.ts')
    const pack = parseContentPack(readContentDir('content'))
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 8, playerRegion: 'kanto', playerTrainer: 'giovanni', gender: 'male', length: 24 } })
    if (s.screen !== 'map') throw new Error('map')
    const strong = Array.from({ length: 6 }, (_, i) => makePokemon(`m${i}`, 'mewtwo', 95, pack))
    s = { ...s, game: { ...s.game, factions: s.game.factions.map(f => (f.id === 'kanto'
      ? { ...f, pokemon: strong, league: { ...f.league, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] }, squads: [{ id: 'sq-kanto-1', nodeId: node, pokemonIds: strong.map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }], nextSquadId: 2 }
      : f)) } }
    return { s, units: strong.map((p, i) => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 2, y: i } })) }
  }

  it('land: pre-battle → battle → result, and the node is ours', async () => {
    const { s: s0, units } = await setup('viridian-city')
    let s = reduce(s0, { type: 'open-pre-battle', purpose: { kind: 'invasion', squadId: 'sq-kanto-1', target: 'new-bark-town' } })
    expect(s.screen).toBe('pre-battle')
    s = reduce(s, { type: 'start-battle', units, tactic: 'aggressive' })
    expect(s.screen).toBe('battle')
    s = reduce(s, { type: 'battle-finished' })
    expect(s.screen).toBe('battle-result')
    if (s.screen === 'battle-result') expect(s.game.nodes.find(n => n.id === 'new-bark-town')!.owner).toBe('kanto')
  })

  it('sea: sets sail without a replay and shows the result screen', async () => {
    const { s: s0, units } = await setup('vermilion-city')
    let s = reduce(s0, { type: 'open-pre-battle', purpose: { kind: 'invasion', squadId: 'sq-kanto-1', target: 'olivine-city' } })
    s = reduce(s, { type: 'start-battle', units, tactic: 'aggressive' })
    expect(s.screen).toBe('battle-result')
    if (s.screen === 'battle-result') expect(s.game.factions.find(f => f.id === 'kanto')!.squads[0]!.voyage?.to).toBe('olivine-city')
  })

  it('a blocked invasion (units outside the squad) stays on pre-battle with the reason', async () => {
    const { s: s0 } = await setup('viridian-city')
    let s = reduce(s0, { type: 'open-pre-battle', purpose: { kind: 'invasion', squadId: 'sq-kanto-1', target: 'new-bark-town' } })
    s = reduce(s, { type: 'start-battle', units: [{ pokemonId: 'nope', role: 'assault', cell: { x: 0, y: 0 } }], tactic: 'aggressive' })
    expect(s).toMatchObject({ screen: 'pre-battle', error: expect.stringMatching(/not in the squad/) })
  })
})

describe('ui store: special boss flow (R-5)', () => {
  it('boss purpose → battle → result; the quest records the win', async () => {
    const { makePokemon, recordDex } = await import('../../src/systems/roster/pokemon.ts')
    const pack = parseContentPack(readContentDir('content'))
    let s: UiState = reduce({ screen: 'new-game' }, { type: 'start', options: { seed: 8, playerRegion: 'johto', playerTrainer: 'ethan', gender: 'male', length: 24, starterChoice: 'cyndaquil' } })
    if (s.screen !== 'map') throw new Error('map')
    const strong = Array.from({ length: 6 }, (_, i) => makePokemon(`m${i}`, 'tyranitar', 100, pack))
    s = { ...s, game: { ...s.game, factions: s.game.factions.map(f => (f.id === 'johto'
      ? recordDex({ ...f, pokemon: strong, squads: [{ ...f.squads[0]!, nodeId: 'new-bark-town', pokemonIds: strong.map(p => p.id) }], league: { ...f.league, champion: true, eliteFourCleared: true, eliteFourBeaten: [0, 1, 2, 3] }, quest: { ...f.quest!, step: 1 } }, ['tyranitar'])
      : f)) } }
    s = reduce(s, { type: 'open-pre-battle', purpose: { kind: 'boss', bossId: 'red', squadId: s.game.factions.find(f => f.id === 'johto')!.squads[0]!.id } })
    expect(s.screen).toBe('pre-battle')
    s = reduce(s, { type: 'start-battle', units: strong.map((p, i) => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 0, y: i } })), tactic: 'aggressive' })
    expect(s.screen).toBe('battle')
    s = reduce(s, { type: 'battle-finished' })
    if (s.screen !== 'battle-result') throw new Error('result')
    const f = s.game.factions.find(x => x.id === 'johto')!
    expect(f.quest).toMatchObject({ done: true, bossesDefeated: ['red'] })
    expect(f.pokemon.some(p => p.species === 'ho-oh')).toBe(true)
  })
})
