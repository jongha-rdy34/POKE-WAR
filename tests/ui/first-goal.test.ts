import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../src/core/types.ts'
import { goalDone } from '../../src/ui/components/FirstGoal.tsx'

// Codex #9-6: the first goal ("catch a pokemon") is met by a capture, not by a bigger roster.
describe('first goal', () => {
  const start = { pokemon: 1, dex: 1, balls: 5, logIndex: 1 }
  const before: GameEvent[] = [{ turn: 0, type: 'capture-succeeded', faction: 'kanto', species: 'pidgey', level: 3, pokemonId: 'p0' }]
  it('a reward pokemon (no capture) does not complete it', () => {
    const log: GameEvent[] = [...before, { turn: 0, type: 'pokemon-added', faction: 'kanto', pokemonId: 'p1', species: 'eevee', level: 5 }]
    expect(goalDone(start, log, 'kanto')).toBe(false)
  })
  it('a capture after the start by this faction completes it; older or other captures do not', () => {
    expect(goalDone(start, before, 'kanto')).toBe(false)
    expect(goalDone(start, [...before, { turn: 0, type: 'capture-succeeded', faction: 'johto', species: 'rattata', level: 3, pokemonId: 'p2' }], 'kanto')).toBe(false)
    expect(goalDone(start, [...before, { turn: 0, type: 'capture-succeeded', faction: 'kanto', species: 'rattata', level: 3, pokemonId: 'p2' }], 'kanto')).toBe(true)
  })
})
