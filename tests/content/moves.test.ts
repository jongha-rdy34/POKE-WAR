import { describe, expect, it } from 'vitest'
import { attackStyle, battleMove, movesForSpecies, pickTableMove, tableStage } from '../../src/content/moves.ts'
import { miniPack } from '../helpers.ts'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'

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

describe('attackStyle (SPEC-delta-playtest2 E: one class, no mixed)', () => {
  const pack = miniPack()
  it('physical if atk ≥ spa (a tie is physical), else special', () => {
    expect(attackStyle(pack.species.charizard!)).toBe('special') // 84 / 109
    expect(attackStyle(pack.species.rattata!)).toBe('physical') // 56 / 25
    expect(attackStyle(pack.species.pikachu!)).toBe('physical') // 55 / 50 (was mixed)
    expect(attackStyle({ ...pack.species.pikachu!, baseStats: { ...pack.species.pikachu!.baseStats, attack: 50, spAttack: 50 } })).toBe('physical')
  })

  it('every move of a species comes from its class when the table has one (the Chimchar line: punches, no aura sphere)', () => {
    const full = parseContentPack(readContentDir('content'))
    for (const sp of ['chimchar', 'monferno', 'infernape']) {
      const s = full.species[sp]
      if (!s) continue
      const cls = attackStyle(s)
      for (const id of movesForSpecies(s, full)) expect(full.moves[id]!.damageClass, `${sp} ${id}`).toBe(cls)
    }
    // Across the whole pack: any move of the other class is a fallback (that table row has none).
    for (const s of Object.values(full.species)) {
      if (full.moveOverrides.species[s.id]) continue
      const cls = attackStyle(s)
      const stage = tableStage(s.evolution.stage, s.evolution.maxStage)
      for (const t of s.types) {
        const picked = pickTableMove(full, t, cls, stage)
        if (picked && full.moves[picked]!.damageClass !== cls) expect(full.movesByType[t]![cls].every(x => !x), `${s.id} ${t}`).toBe(true)
      }
    }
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

  it('matches the confirmed table docs/design/06-moves-table.md (names and PokeAPI power; SPEC-delta-partner-moves §2)', () => {
    const KO: Record<string, string> = {
      노말: 'normal', 불꽃: 'fire', 물: 'water', 풀: 'grass', 전기: 'electric', 얼음: 'ice', 격투: 'fighting', 독: 'poison', 땅: 'ground',
      비행: 'flying', 에스퍼: 'psychic', 벌레: 'bug', 바위: 'rock', 고스트: 'ghost', 드래곤: 'dragon', 악: 'dark', 강철: 'steel', 페어리: 'fairy',
    }
    const rows = readFileSync('docs/design/06-moves-table.md', 'utf8').split('\n')
      .map(l => l.split('|').slice(1, -1).map(c => c.trim())).filter(c => c.length === 7 && KO[c[0]!])
    expect(rows).toHaveLength(18)
    for (const [ko, ...cells] of rows) {
      const type = KO[ko!]!
      const ids = [...table[type as keyof typeof table]!.physical, ...table[type as keyof typeof table]!.special]
      cells.forEach((cell, i) => {
        const id = ids[i]
        if (cell.includes('빈칸')) return expect(id, `${type}[${i}]`).toBeNull()
        const m = moves[id!]!
        expect(`${m.name.ko} ${m.power}`, `${type}[${i}]`).toBe(cell)
      })
    }
  })

  it('table notes: snarl hits an area; icicle-crash and poltergeist are non-contact (mid range)', async () => {
    const { parseContentPack } = await import('../../src/content/load.ts')
    const { readContentDir } = await import('../../scripts/lib/read-content.ts')
    const pack = parseContentPack(readContentDir('content'))
    expect(battleMove(pack.moves.snarl!, pack).area).toBe(true)
    for (const id of ['icicle-crash', 'poltergeist']) expect(battleMove(pack.moves[id]!, pack).range).toBe(pack.balance.moves.range.mid)
  })

  it('cooldown by range band (option B): melee ×0.85, mid ×1.0, long ×1.15 of 20 + power × 0.2', async () => {
    const { parseContentPack } = await import('../../src/content/load.ts')
    const { readContentDir } = await import('../../scripts/lib/read-content.ts')
    const pack = parseContentPack(readContentDir('content'))
    expect(pack.balance.moves.cooldown.bandFactor).toEqual({ melee: 0.85, mid: 1, long: 1.15 })
    expect(pack.balance.battle.rangeBand).toEqual({ melee: 1.4, mid: 1.2, long: 0.8 }) // SPEC-delta-playtest3 D4: physical-only wins 53% at 0.8
    const cd = (id: string) => battleMove(pack.moves[id]!, pack).cooldownTicks
    expect(cd('waterfall')).toBe(Math.round(36 * 0.85)) // melee, power 80
    expect(cd('seed-bomb')).toBe(36) // mid (non-contact), power 80
    expect(cd('surf')).toBe(Math.round(38 * 1.15)) // long, power 90
    expect(Math.abs(cd('volt-tackle') - cd('close-combat') / 1.5)).toBeLessThanOrEqual(1) // both melee 120
  })

  it('blank cells fall back to the nearest stage of the same class', () => {
    const t = { ...tables }
    expect(pickTableMove(t, 'psychic', 'physical', 1)).toBe('psycho-cut')
    expect(pickTableMove(t, 'dark', 'special', 1)).toBe('snarl')
    expect(pickTableMove(t, 'fairy', 'physical', 1)).toBe('play-rough')
    expect(pickTableMove(t, 'fairy', 'physical', 2)).toBe('play-rough')
  })

  it('SPEC example: charmander → ember, charmeleon → flamethrower, charizard → fire-blast + hurricane', () => {
    const t = { ...tables, balance: BalanceSchema.parse(read('content/balance.json')) }
    expect(movesForSpecies(species.charmander!, t)).toEqual(['ember'])
    expect(movesForSpecies(species.charmeleon!, t)).toEqual(['flamethrower'])
    expect(movesForSpecies(species.charizard!, t)).toEqual(['fire-blast', 'hurricane'])
  })

  it('ekans, slowpoke and geodude follow the table (overrides removed by the user); the krabby line uses physical moves', () => {
    const t = { ...tables, balance: BalanceSchema.parse(read('content/balance.json')) }
    for (const id of ['ekans', 'slowpoke', 'geodude']) expect(overrides.species[id], id).toBeUndefined()
    expect(movesForSpecies(species.ekans!, t)).toEqual(['poison-fang'])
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
