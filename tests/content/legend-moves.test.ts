import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { battleMovesFor } from '../../src/content/moves.ts'

// phase 12 L5: content/legend-moves.json must match the user's draft (design 10 appendix + 확정 해석).
const pack = parseContentPack(readContentDir('content'))
type Row = { species: string; name: string; power: number | null; shape: string; extra?: Record<string, unknown> }
const DRAFT: Row[] = [
  { species: 'zapdos', name: '번개폭풍', power: 110, shape: 'random-cell', extra: { channel: { hits: 3, interval: 10 } } },
  { species: 'zapdos', name: '10만볼트', power: 90, shape: 'ref' },
  { species: 'entei', name: '대격분', power: 120, shape: 'self-square:2' },
  { species: 'entei', name: '신속', power: 80, shape: 'single', extra: { range: 4, rush: { pierce: false } } },
  { species: 'regice', name: '빙하의 수호', power: null, shape: 'self-square:3', extra: { stun: { ticks: 10 } } },
  { species: 'regice', name: '냉동빔', power: 90, shape: 'ref' },
  { species: 'latios', name: '라스트버지', power: 95, shape: 'line:2' },
  { species: 'latios', name: '용성군', power: 130, shape: 'target-square:2' },
]

describe('legend moves data = the user draft (phase 12 L5)', () => {
  it('every listed move is there with its power, shape and effects', () => {
    for (const r of DRAFT) {
      const list = pack.legendMoves[r.species]!
      expect(list, r.species).toBeDefined()
      const found = list.map(m => ('ref' in m ? { name: pack.moves[m.ref]!.name.ko, power: pack.moves[m.ref]!.power, shape: 'ref', m } : { name: m.name, power: m.power, shape: 'size' in m.shape ? `${m.shape.kind}:${m.shape.size}` : 'pierce' in m.shape ? `${m.shape.kind}:${m.shape.pierce}` : m.shape.kind, m })).find(x => x.name === r.name)
      expect(found, `${r.species} ${r.name}`).toBeDefined()
      expect(found!.power, r.name).toBe(r.power)
      expect(found!.shape, r.name).toBe(r.shape)
      for (const [k, v] of Object.entries(r.extra ?? {})) expect((found!.m as Record<string, unknown>)[k], `${r.name}.${k}`).toEqual(v)
    }
    for (const sp of Object.keys(pack.legendMoves)) expect(pack.legendMoves[sp]!.length, sp).toBe(DRAFT.filter(r => r.species === sp).length)
  })

  it('legend species fight with exactly these moves', () => {
    expect(battleMovesFor(pack.species.zapdos!, pack).map(m => m.id)).toEqual(['thunder-storm-pw', 'thunderbolt'])
    expect(battleMovesFor(pack.species.latios!, pack).every(m => m.effect)).toBe(true)
  })
})
