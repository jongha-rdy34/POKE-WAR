import { describe, expect, it } from 'vitest'
import { attackStyle, battleMove, movesForSpecies, tableStage } from '../../src/content/moves.ts'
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

describe('attackStyle (SPEC-delta-balance-capture §4)', () => {
  const pack = miniPack()
  it('physical if atk ≥ spa × ratio, special if spa ≥ atk × ratio, else mixed', () => {
    expect(attackStyle(pack.species.charizard!, pack.balance)).toBe('special') // 84 / 109
    expect(attackStyle(pack.species.rattata!, pack.balance)).toBe('physical') // 56 / 25
    expect(attackStyle(pack.species.pikachu!, pack.balance)).toBe('mixed') // 55 / 50
  })
})

describe('movesForSpecies (mini pack)', () => {
  const pack = miniPack()
  it('charizard (special) = fire-blast + air-slash', () => {
    expect(movesForSpecies(pack.species.charizard!, pack)).toEqual(['fire-blast', 'air-slash'])
  })
  it('charmander = ember, charmeleon = flamethrower (special style, physical fire row empty → special)', () => {
    expect(movesForSpecies(pack.species.charmander!, pack)).toEqual(['ember'])
    expect(movesForSpecies(pack.species.charmeleon!, pack)).toEqual(['flamethrower'])
  })
  it('empty cells fall back to the nearest stage in the same class', () => {
    // pidgey (physical 45 vs 35 → physical), non-evolving → stage 3; flying physical has only stage 2.
    expect(movesForSpecies(pack.species.pidgey!, pack)).toEqual(['wing-attack'])
  })
  it('species override replaces the table result', () => {
    const withOverride = { ...pack, moveOverrides: { ...pack.moveOverrides, species: { charizard: ['flamethrower'] } } }
    expect(movesForSpecies(pack.species.charizard!, withOverride)).toEqual(['flamethrower'])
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
  const { TYPES, MovesByType, MoveOverrides, Move, Species, Balance: BalanceSchema } = await import('../../src/content/schema.ts')
  const read = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'))
  const table = MovesByType.parse(read('content/moves-by-type.json'))
  const overrides = MoveOverrides.parse(read('content/move-overrides.json'))
  const moves = Object.fromEntries(Move.array().parse(read('content/generated/moves.json')).map(m => [m.id, m]))
  const species = Object.fromEntries(Species.array().parse(read('content/generated/species.json')).map(s => [s.id, s]))
  const tables = { movesByType: table, moveOverrides: overrides }

  it('18 types × {physical, special} × 3 stages: every move has the row type and class', () => {
    expect(Object.keys(table).sort()).toEqual([...TYPES].sort())
    for (const type of TYPES) {
      for (const cls of ['physical', 'special'] as const) {
        for (const id of table[type]![cls]) {
          if (id === null) continue
          expect(moves[id]?.type, `${type}/${cls}: ${id}`).toBe(type)
          expect(moves[id]?.damageClass, `${type}/${cls}: ${id}`).toBe(cls)
        }
      }
    }
  })

  it('SPEC example: charmander → ember, charmeleon → flamethrower, charizard → fire-blast + air-slash', () => {
    const t = { ...tables, balance: BalanceSchema.parse(read('content/balance.json')) }
    expect(movesForSpecies(species.charmander!, t)).toEqual(['ember'])
    expect(movesForSpecies(species.charmeleon!, t)).toEqual(['flamethrower'])
    expect(movesForSpecies(species.charizard!, t)).toEqual(['fire-blast', 'air-slash'])
  })

  it('delta examples: ekans uses poison-sting; the krabby line uses physical moves', () => {
    const t = { ...tables, balance: BalanceSchema.parse(read('content/balance.json')) }
    expect(movesForSpecies(species.ekans!, t)).toEqual(['poison-sting'])
    expect(movesForSpecies(species.slowpoke!, t)).toEqual(['confusion'])
    expect(movesForSpecies(species.geodude!, t)).toEqual(['rock-throw'])
    for (const id of movesForSpecies(species.krabby!, t)) expect(moves[id]!.damageClass).toBe('physical')
    for (const id of movesForSpecies(species.kingler!, t)) expect(moves[id]!.damageClass).toBe('physical')
  })

  it('every species gets 1–2 damaging moves', () => {
    const t = { ...tables, balance: BalanceSchema.parse(read('content/balance.json')) }
    for (const s of Object.values(species)) {
      const ids = movesForSpecies(s, t)
      expect(ids.length, s.id).toBeGreaterThanOrEqual(1)
      for (const id of ids) expect(moves[id]?.power, `${s.id}: ${id}`).toBeGreaterThan(0)
    }
  })
})
