import { describe, expect, it } from 'vitest'
import { battleMove, movesForSpecies, tableStage } from '../../src/content/moves.ts'
import { miniPack } from '../helpers.ts'

describe('tableStage (SPEC open question → SPEC-battle.md)', () => {
  it('3-stage lines map 1:1', () => {
    expect([1, 2, 3].map(s => tableStage(s as 1 | 2 | 3, 3))).toEqual([1, 2, 3])
  })
  it('2-stage lines use table 1 then the final table', () => {
    expect(tableStage(1, 2)).toBe(1)
    expect(tableStage(2, 2)).toBe(3)
  })
  it('non-evolving species use the final table', () => {
    expect(tableStage(1, 1)).toBe(3)
  })
})

describe('movesForSpecies', () => {
  const pack = miniPack()
  it('charizard = fire-blast + air-slash', () => {
    expect(movesForSpecies(pack.species.charizard!, pack)).toEqual(['fire-blast', 'air-slash'])
  })
  it('charmander = ember, charmeleon = flamethrower', () => {
    expect(movesForSpecies(pack.species.charmander!, pack)).toEqual(['ember'])
    expect(movesForSpecies(pack.species.charmeleon!, pack)).toEqual(['flamethrower'])
  })
  it('species override replaces the table result', () => {
    const withOverride = { ...pack, moveOverrides: { ...pack.moveOverrides, species: { charizard: ['flamethrower'] } } }
    expect(movesForSpecies(pack.species.charizard!, withOverride)).toEqual(['flamethrower'])
  })
  it('types missing from the table are skipped (mini pack has no normal row)', () => {
    expect(movesForSpecies(pack.species.pidgey!, pack)).toEqual(['air-slash'])
  })
})

describe('battleMove (range / cooldown / area derivation)', () => {
  const pack = miniPack()
  const b = pack.balance.moves
  it('special moves are long range', () => {
    expect(battleMove(pack.moves.ember!, pack).range).toBe(b.range.long)
  })
  it('contact physical moves are melee', () => {
    expect(battleMove(pack.moves.tackle!, pack)).toMatchObject({ contact: true, range: b.range.melee })
  })
  it('non-contact physical override → mid range', () => {
    expect(battleMove(pack.moves['razor-leaf']!, pack)).toMatchObject({ contact: false, range: b.range.mid })
  })
  it('area is derived from PokeAPI target', () => {
    expect(battleMove(pack.moves.surf!, pack).area).toBe(true)
    expect(battleMove(pack.moves['razor-leaf']!, pack).area).toBe(true)
    expect(battleMove(pack.moves.ember!, pack).area).toBe(false)
  })
  it('cooldown grows with power and respects the minimum', () => {
    const weak = battleMove(pack.moves.ember!, pack).cooldownTicks
    const strong = battleMove(pack.moves['fire-blast']!, pack).cooldownTicks
    expect(strong).toBeGreaterThan(weak)
    expect(weak).toBeGreaterThanOrEqual(b.cooldown.minTicks)
  })
})

describe('real content: representative move table', async () => {
  const { readFileSync } = await import('node:fs')
  const { TYPES, MovesByType, MoveOverrides, Move, Species } = await import('../../src/content/schema.ts')
  const read = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'))
  const table = MovesByType.parse(read('content/moves-by-type.json'))
  const overrides = MoveOverrides.parse(read('content/move-overrides.json'))
  const moves = Object.fromEntries(Move.array().parse(read('content/generated/moves.json')).map(m => [m.id, m]))
  const species = Object.fromEntries(Species.array().parse(read('content/generated/species.json')).map(s => [s.id, s]))
  const tables = { movesByType: table, moveOverrides: overrides }

  it('fills 18 types × 3 stages with existing moves of the same type', () => {
    expect(Object.keys(table).sort()).toEqual([...TYPES].sort())
    for (const type of TYPES) {
      for (const id of table[type]!) expect(moves[id]?.type, `${type}: ${id}`).toBe(type)
    }
  })

  it('SPEC example: charmander → ember, charmeleon → flamethrower, charizard → fire-blast + air-slash', () => {
    expect(movesForSpecies(species.charmander!, tables)).toEqual(['ember'])
    expect(movesForSpecies(species.charmeleon!, tables)).toEqual(['flamethrower'])
    expect(movesForSpecies(species.charizard!, tables)).toEqual(['fire-blast', 'air-slash'])
  })

  it('every species gets 1–2 damaging moves', () => {
    for (const s of Object.values(species)) {
      const ids = movesForSpecies(s, tables)
      expect(ids.length, s.id).toBeGreaterThanOrEqual(1)
      for (const id of ids) expect(moves[id]?.power, `${s.id}: ${id}`).toBeGreaterThan(0)
    }
  })
})
