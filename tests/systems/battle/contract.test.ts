import { describe, expect, it } from 'vitest'
import { LOG_1V1, SETUP_1V1 } from '../../fixtures/battle-1v1.ts'

describe('battle contract fixtures', () => {
  it('log units mirror the setup and events are tick-ordered', () => {
    expect(LOG_1V1.units.map(u => u.pokemonId)).toEqual([...SETUP_1V1.attacker.units, ...SETUP_1V1.defender.units].map(u => u.pokemonId))
    const ticks = LOG_1V1.events.map(e => e.tick)
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b))
    expect(LOG_1V1.units[1]!.hpEnd).toBe(0)
  })
})
