import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { battleMovesFor } from '../../src/content/moves.ts'

// phase 12 L5: content/legend-moves.json must match the user's draft (design 10 appendix + 확정 해석).
const pack = parseContentPack(readContentDir('content'))
type Row = { species: string; name: string; power: number | null; shape: string; extra?: Record<string, unknown> }
const DRAFT: Row[] = [
  // Kanto
  { species: 'moltres', name: '열풍', power: 95, shape: 'target-rect:2x3', extra: { range: 3 } },
  { species: 'moltres', name: '째려보기', power: null, shape: 'all-enemies', extra: { stun: { ticks: 5 } } },
  { species: 'articuno', name: '절대영도', power: 90, shape: 'self-square:3' },
  { species: 'articuno', name: '날개쉬기', power: null, shape: 'single', extra: { heal: { percent: 0.25, to: 'self' } } },
  { species: 'zapdos', name: '번개폭풍', power: 110, shape: 'random-cell', extra: { channel: { hits: 3, interval: 10 } } },
  { species: 'zapdos', name: '10만볼트', power: 90, shape: 'ref' },
  { species: 'mewtwo', name: '사이코브레이크', power: 100, shape: 'multi-target:2', extra: { range: 'inf' } },
  { species: 'mewtwo', name: '파괴광선', power: 75, shape: 'front-rect:12x1', extra: { channel: { hits: 2, interval: 5 } } },
  // Johto
  { species: 'entei', name: '대격분', power: 120, shape: 'self-square:2', extra: { cooldownTicks: 37 } },
  { species: 'entei', name: '신속', power: 80, shape: 'single', extra: { range: 4, rush: { pierce: false, to: 'target' }, cooldownTicks: 37 } },
  { species: 'suicune', name: '절대영도', power: 90, shape: 'self-square:3' },
  { species: 'suicune', name: '열탕', power: 80, shape: 'single', extra: { statuses: [{ kind: 'debuff', stat: 'dealt', value: -0.2, ticks: 30, to: 'hits' }] } },
  { species: 'raikou', name: '질풍신뢰', power: 90, shape: 'single', extra: { range: 4, rush: { pierce: false, to: 'target' } } },
  { species: 'raikou', name: '방전', power: 80, shape: 'self-square:3' },
  { species: 'ho-oh', name: '성스러운불꽃', power: 100, shape: 'target-rect:2x3', extra: { range: 3, statuses: [{ kind: 'debuff', stat: 'dealt', value: -0.5, ticks: 10, to: 'hits' }] } },
  { species: 'ho-oh', name: '재생하는 불꽃', power: null, shape: 'self-square:3', extra: { heal: { percent: 0.3, to: 'allies' } } },
  { species: 'lugia', name: '에어로블라스트', power: 100, shape: 'front-rect:4x3' },
  { species: 'lugia', name: '수호의 부적', power: null, shape: 'self-square:3', extra: { statuses: [{ kind: 'buff', stat: 'taken', value: -0.2, ticks: 30, to: 'allies' }] } },
  // Hoenn
  { species: 'regirock', name: '암석의 수호', power: null, shape: 'self-square:3', extra: { taunt: { ticks: 50 }, statuses: [{ kind: 'buff', stat: 'taken', value: -0.5, ticks: 50, to: 'self' }] } },
  { species: 'regirock', name: '스톤에지', power: 100, shape: 'ref' },
  { species: 'regice', name: '빙하의 수호', power: null, shape: 'self-square:3', extra: { stun: { ticks: 10 }, taunt: { ticks: 50 } } },
  { species: 'regice', name: '냉동빔', power: 90, shape: 'ref' },
  { species: 'registeel', name: '강철의 수호', power: null, shape: 'self-columns:3', extra: { statuses: [{ kind: 'buff', stat: 'taken', value: -0.3, ticks: 30, to: 'allies' }] } },
  { species: 'registeel', name: '러스터캐논', power: 80, shape: 'ref' },
  { species: 'latias', name: '미스트볼', power: 95, shape: 'single', extra: { statuses: [{ kind: 'debuff', stat: 'dealt', value: -0.2, ticks: 30, to: 'hits' }] } },
  { species: 'latias', name: '치유파동', power: null, shape: 'single', extra: { range: 'inf', heal: { percent: 0.3, to: 'lowest-ally' } } },
  { species: 'latios', name: '라스트버지', power: 95, shape: 'line:2' },
  { species: 'latios', name: '용성군', power: 130, shape: 'target-square:2' },
  { species: 'groudon', name: '단애의칼', power: 120, shape: 'front-rect:3x5' },
  { species: 'groudon', name: '분연', power: 150, shape: 'self-square:5', extra: { hpPower: 150 } },
  { species: 'kyogre', name: '근원의파동', power: 110, shape: 'front-rect:3x6' },
  { species: 'kyogre', name: '해수스파우팅', power: 150, shape: 'multi-target:4', extra: { range: 'inf', hpPower: 150 } },
  { species: 'rayquaza', name: '화룡점정', power: 120, shape: 'single', extra: { range: 'inf', rush: { pierce: true, to: 'rearmost' }, invulnerableTicks: 15 } }, // phase 15 T5
  { species: 'rayquaza', name: '용성군', power: 130, shape: 'target-square:3' },
  // Sinnoh (data now, appearance in the Sinnoh phase)
  { species: 'uxie', name: '신통력', power: 90, shape: 'target-square:3' },
  { species: 'uxie', name: '봉인', power: null, shape: 'self-square:5', extra: { stun: { ticks: 10 } } },
  { species: 'mesprit', name: '사이코키네시스', power: 90, shape: 'target-square:2' },
  { species: 'mesprit', name: '치유파동', power: null, shape: 'self-square:5', extra: { heal: { percent: 0.15, to: 'allies' } } },
  { species: 'azelf', name: '미래예지', power: 120, shape: 'target-square:3', extra: { delayTicks: 20 } },
  { species: 'azelf', name: '나쁜음모', power: null, shape: 'single', extra: { statuses: [{ kind: 'buff', stat: 'dealt', value: 0.5, ticks: 50, to: 'self' }] } },
  { species: 'dialga', name: '시간의포효', power: 150, shape: 'front-rect:3x6' },
  { species: 'dialga', name: '시간의 신', power: null, shape: 'all-enemies', extra: { stun: { ticks: 10 } } },
  { species: 'palkia', name: '공간절단', power: 100, shape: 'target-square:3', extra: { range: 'inf' } },
  { species: 'palkia', name: '아쿠아테일', power: 90, shape: 'front-rect:3x3' },
  { species: 'giratina', name: '섀도다이브', power: 120, shape: 'single', extra: { vanishTicks: 10 } },
  { species: 'giratina', name: '용의파동', power: 85, shape: 'line:3' },
  // Phase 15 T4: Arceus
  { species: 'arceus', name: '심판의 뭉치', power: 100, shape: 'all-enemies', extra: { range: 'inf', ignoreTypes: true } },
  { species: 'arceus', name: '창조신의 가호', power: null, shape: 'single', extra: { heal: { percent: 0.2, to: 'all-allies' } } },
]

const shapeKey = (sh: Record<string, unknown> & { kind: string }) =>
  'size' in sh ? `${sh.kind}:${sh.size}` : 'pierce' in sh ? `${sh.kind}:${sh.pierce}` : 'length' in sh ? `${sh.kind}:${sh.length}x${sh.width}`
    : 'count' in sh && sh.count !== undefined ? `${sh.kind}:${sh.count}` : 'width' in sh ? `${sh.kind}:${sh.width}` : sh.kind

describe('legend moves data = the user draft (phase 12 L5)', () => {
  it('every listed move is there with its power, shape and effects', () => {
    for (const r of DRAFT) {
      const list = pack.legendMoves[r.species]!
      expect(list, r.species).toBeDefined()
      const found = list.map(m => ('ref' in m ? { name: pack.moves[m.ref]!.name.ko, power: pack.moves[m.ref]!.power, shape: 'ref', m } : { name: m.name, power: m.power, shape: shapeKey(m.shape), m })).find(x => x.name === r.name)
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

  it('all 24 legends and super legends (Arceus from phase 15) have signature moves; the super legends\' show a cut-in (presentation)', async () => {
    expect(Object.keys(pack.legendMoves).sort()).toEqual([...new Set(DRAFT.map(r => r.species))].sort())
    expect(Object.keys(pack.legendMoves)).toHaveLength(24)
    const pres = (await import('../../content/presentation.json')).default as { tiers: Record<string, string>; moves: Record<string, { cutIn?: boolean }> }
    for (const [sp, tier] of Object.entries(pres.tiers)) {
      for (const m of pack.legendMoves[sp]!) if (!('ref' in m)) expect(!!pres.moves[m.id]?.cutIn, `${sp} ${m.id}`).toBe(tier === 'box')
    }
  })

  it('Entei: Extreme Speed and Raging Fury share Raging Fury\'s cooldown (user decision 2026-12-06)', () => {
    const [fury, speed] = battleMovesFor(pack.species.entei!, pack)
    expect(fury!.cooldownTicks).toBe(37)
    expect(speed!.cooldownTicks).toBe(fury!.cooldownTicks)
  })
})

