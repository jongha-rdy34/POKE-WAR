import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../src/core/commands.ts'
import { createGame, GameSetupError, type NewGameOptions } from '../../src/core/create-game.ts'
import { advanceTurn, calendar, TURN_PHASES } from '../../src/core/turn.ts'
import type { Command, GameState } from '../../src/core/types.ts'
import { miniPack } from '../helpers.ts'

const opts: NewGameOptions = { seed: 42, playerRegion: 'kanto', playerTrainer: 'red', gender: 'female', length: 36 }

function run(state: GameState, turns: number): GameState {
  let s = state
  for (let i = 0; i < turns; i++) s = advanceTurn(s, miniPack())
  return s
}

describe('createGame', () => {
  it('creates one faction per region with capitals, owners and start resources', () => {
    const s = createGame(opts, miniPack())
    expect(s.turn).toBe(0)
    expect(s.status).toBe('playing')
    expect(s.factions.map(f => f.id).sort()).toEqual(['johto', 'kanto'])
    const kanto = s.factions.find(f => f.id === 'kanto')!
    expect(kanto).toMatchObject({ controller: 'player', trainerId: 'red', gender: 'female', homeNodeId: 'viridian-city', pokemon: [], buildings: {}, badges: 0, armyNodeId: 'viridian-city' })
    expect(kanto.resources).toEqual({ pokedollar: 1000, berries: 200, pokeballs: 10, 'rare-candy': 0, apricorn: 0, 'evolution-stone': 0 })
    const johto = s.factions.find(f => f.id === 'johto')!
    expect(johto.controller).toBe('ai')
    expect(johto.trainerId).toBe('ethan')
    expect(s.nodes.find(n => n.id === 'route-22')).toEqual({ id: 'route-22', regionId: 'kanto', owner: 'kanto', level: 1 })
    expect(s.log[0]).toMatchObject({ type: 'game-started', seed: 42, playerFaction: 'kanto' })
  })

  it('uses the trainer startNodeId as home when present', () => {
    const pack = miniPack()
    const withStart = { ...pack, trainers: pack.trainers.map(t => (t.id === 'red' ? { ...t, startNodeId: 'pallet-town' } : t)) }
    expect(createGame(opts, withStart).factions.find(f => f.id === 'kanto')!.homeNodeId).toBe('pallet-town')
  })

  it('rejects a trainer from another region and unknown regions', () => {
    expect(() => createGame({ ...opts, playerTrainer: 'ethan' }, miniPack())).toThrow(GameSetupError)
    expect(() => createGame({ ...opts, playerRegion: 'sinnoh' }, miniPack())).toThrow(GameSetupError)
  })

  it('is deterministic for the same options', () => {
    expect(createGame(opts, miniPack())).toEqual(createGame(opts, miniPack()))
  })
})

describe('advanceTurn', () => {
  it('runs phases in SPEC order', () => {
    expect(TURN_PHASES).toEqual(['income', 'events', 'movement-battle', 'stability-tension', 'quests-victory'])
  })

  it('advances the month counter and calendar', () => {
    const s = run(createGame(opts, miniPack()), 13)
    expect(s.turn).toBe(13)
    expect(calendar(s, miniPack().balance)).toEqual({ year: 2, month: 2 })
    expect(s.log.filter(e => e.type === 'turn-ended')).toHaveLength(13)
  })

  it('same input → deep-equal state after 36 turns', () => {
    expect(run(createGame(opts, miniPack()), 36)).toEqual(run(createGame(opts, miniPack()), 36))
  })

  it.each([[24, 24], [36, 36]] as const)('length %i ends after %i turns and then stops changing', (length, turns) => {
    const s = run(createGame({ ...opts, length }, miniPack()), turns)
    expect(s.status).toBe('ended')
    expect(s.log.at(-1)).toMatchObject({ type: 'game-ended', reason: 'length-reached' })
    expect(advanceTurn(s, miniPack())).toBe(s)
    const almost = run(createGame({ ...opts, length }, miniPack()), turns - 1)
    expect(almost.status).toBe('playing')
  })

  it('unlimited games keep going', () => {
    expect(run(createGame({ ...opts, length: 'unlimited' }, miniPack()), 100).status).toBe('playing')
  })
})

describe('applyCommand', () => {
  it('accepts a valid command and logs it', () => {
    const s = createGame(opts, miniPack())
    const next = applyCommand(s, { type: 'pass', faction: 'kanto' }, miniPack())
    expect(next.log.at(-1)).toMatchObject({ type: 'command-accepted' })
  })

  it.each<[string, (s: GameState) => GameState, unknown]>([
    ['unknown faction', s => s, { type: 'pass', faction: 'sinnoh' }],
    ['unknown command type', s => s, { type: 'nuke', faction: 'kanto' }],
    ['game already ended', s => ({ ...s, status: 'ended' }), { type: 'pass', faction: 'kanto' }],
  ])('rejects %s without changing anything but the log', (_, prep, cmd) => {
    const s = prep(createGame(opts, miniPack()))
    const next = applyCommand(s, cmd as Command, miniPack())
    const { log: _l1, ...restBefore } = s
    const { log: _l2, ...restAfter } = next
    expect(restAfter).toEqual(restBefore)
    expect(next.log).toHaveLength(s.log.length + 1)
    expect(next.log.at(-1)).toMatchObject({ type: 'command-rejected' })
  })
})
