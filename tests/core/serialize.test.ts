import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../src/core/commands.ts'
import { createGame, SCHEMA_VERSION } from '../../src/core/create-game.ts'
import { deserialize, SaveError, serialize } from '../../src/core/serialize.ts'
import { advanceTurn } from '../../src/core/turn.ts'
import type { GameState } from '../../src/core/types.ts'
import { miniPack } from '../helpers.ts'

const start = () => createGame({ seed: 7, playerRegion: 'johto', playerTrainer: 'ethan', gender: 'male', length: 36 }, miniPack())

function run(state: GameState, turns: number): GameState {
  let s = state
  for (let i = 0; i < turns; i++) {
    s = applyCommand(s, { type: 'pass', faction: 'johto' }, miniPack())
    s = advanceTurn(s, miniPack())
  }
  return s
}

describe('serialize / deserialize', () => {
  it('10 turns → save → load → 10 turns equals 20 straight turns', () => {
    const resumed = run(deserialize(serialize(run(start(), 10))), 10)
    expect(resumed).toEqual(run(start(), 20))
  })

  it('round trip is lossless', () => {
    const s = run(start(), 3)
    expect(deserialize(serialize(s))).toEqual(s)
  })

  it('rejects a different schema version with a clear error', () => {
    const json = JSON.stringify({ ...start(), schemaVersion: SCHEMA_VERSION + 1 })
    expect(() => deserialize(json)).toThrow(SaveError)
    expect(() => deserialize(json)).toThrow(/version/)
  })

  it('rejects non-JSON input', () => {
    expect(() => deserialize('{not json')).toThrow(/JSON/)
  })

  it('rejects a corrupted save and names the bad field', () => {
    const broken = { ...start(), turn: 'soon' }
    expect(() => deserialize(JSON.stringify(broken))).toThrow(/turn/)
    const badRng = { ...start(), rng: [1, 2, 3] }
    expect(() => deserialize(JSON.stringify(badRng))).toThrow(/rng/)
  })
})
