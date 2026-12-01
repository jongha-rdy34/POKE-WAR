import { describe, expect, it } from 'vitest'
import type { BattleLog, BattleSetup } from '../../../src/systems/battle/types.ts'

/** Hand-written 1:1 fixture: compiles against the contract and doubles as a battle-view fixture (T20). */
export const SETUP_1V1: BattleSetup = {
  kind: 'mock',
  attacker: {
    faction: 'kanto', commander: 'red', tactic: 'aggressive', modifiers: { damageDealt: 1, damageTaken: 1 },
    units: [{ pokemonId: 'pk-1', species: 'charizard', level: 50, hp: 153, role: 'assault', cell: { x: 2, y: 3 } }],
  },
  defender: {
    faction: null, commander: null, tactic: 'defensive', modifiers: { damageDealt: 1, damageTaken: 1 },
    units: [{ pokemonId: 'gym-1', species: 'pidgey', level: 30, hp: 70, role: 'hold', cell: { x: 9, y: 3 } }],
  },
}

export const LOG_1V1: BattleLog = {
  kind: 'mock',
  grid: { width: 12, height: 8 },
  ticksPerSecond: 10,
  units: [
    { unit: 0, side: 'attacker', pokemonId: 'pk-1', species: 'charizard', level: 50, maxHp: 153, hpStart: 153, hpEnd: 153, start: { x: 2, y: 3 }, fainted: false, withdrawn: false, moves: ['fire-blast', 'air-slash'] },
    { unit: 1, side: 'defender', pokemonId: 'gym-1', species: 'pidgey', level: 30, maxHp: 70, hpStart: 70, hpEnd: 0, start: { x: 9, y: 3 }, fainted: true, withdrawn: false, moves: ['air-slash'] },
  ],
  events: [
    { tick: 1, type: 'move', unit: 0, from: { x: 2, y: 3 }, to: { x: 3, y: 3 } },
    { tick: 8, type: 'move', unit: 0, from: { x: 3, y: 3 }, to: { x: 4, y: 3 } },
    { tick: 9, type: 'use-move', unit: 1, move: 'air-slash', target: 0, area: false },
    { tick: 9, type: 'miss', unit: 1, target: 0 },
    { tick: 12, type: 'use-move', unit: 0, move: 'fire-blast', target: 1, area: false },
    { tick: 12, type: 'damage', unit: 0, target: 1, amount: 70, hpAfter: 0, effectiveness: 1 },
    { tick: 12, type: 'faint', unit: 1 },
  ],
  result: { winner: 'attacker', reason: 'wipeout', ticks: 12 },
}

describe('battle contract fixtures', () => {
  it('log units mirror the setup and events are tick-ordered', () => {
    expect(LOG_1V1.units.map(u => u.pokemonId)).toEqual([...SETUP_1V1.attacker.units, ...SETUP_1V1.defender.units].map(u => u.pokemonId))
    const ticks = LOG_1V1.events.map(e => e.tick)
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b))
    expect(LOG_1V1.units[1]!.hpEnd).toBe(0)
  })
})
