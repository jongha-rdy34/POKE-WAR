import { describe, expect, it } from 'vitest'
import { announcements, cellsText, nextLines } from '../../src/battle-view/announce.ts'
import type { BattleLog } from '../../src/systems/battle/types.ts'
import { miniPack } from '../helpers.ts'

const pack = miniPack()
const u = (unit: number, side: 'attacker' | 'defender', species: string) => ({ unit, side, pokemonId: `p${unit}`, species, level: 30, maxHp: 100, hpStart: 100, hpEnd: 0, start: { x: 0, y: 0 }, fainted: false, withdrawn: false, moves: [] })

// Codex #9-5: states and floor warnings have a text path for screen readers.
describe('battle announcements', () => {
  it('stun, taunt, buffs, debuffs, vanish and delayed hits become sentences at their tick', () => {
    const log: BattleLog = {
      kind: 'war', grid: { width: 12, height: 8 }, ticksPerSecond: 10,
      units: [u(0, 'attacker', 'pikachu'), u(1, 'defender', 'charizard')],
      events: [
        { tick: 5, type: 'status', unit: 0, target: 1, kind: 'stun', value: 0, untilTick: 15 },
        { tick: 5, type: 'status', unit: 0, target: 1, kind: 'taunt', value: 0, untilTick: 55 },
        { tick: 6, type: 'status', unit: 0, target: 0, kind: 'buff', value: -0.2, untilTick: 46, stat: 'taken' },
        { tick: 6, type: 'status', unit: 0, target: 1, kind: 'debuff', value: -0.3, untilTick: 46 },
        { tick: 7, type: 'delayed', unit: 0, cells: [{ x: 8, y: 2 }, { x: 10, y: 4 }], hitTick: 37 },
        { tick: 15, type: 'status-end', unit: 1, target: 1, kind: 'stun' },
      ],
      result: { winner: 'attacker', reason: 'wipeout', ticks: 60 },
    }
    const a = announcements(log, pack)
    expect(a.map(x => x.tick)).toEqual([5, 5, 6, 6, 7, 15])
    expect(a[0]!.text).toBe('방어 측 리자몽 정지 1초')
    expect(a[1]!.text).toContain('도발됨')
    expect(a[2]!.text).toBe('공격 측 피카츄 받는 피해 −20% 4초')
    expect(a[3]!.text).toBe('방어 측 리자몽 주는 피해 −30% 4초')
    expect(a[4]!.text).toContain('3초 뒤 가로 9–11, 세로 3–5')
    expect(a[5]!.text).toBe('방어 측 리자몽 정지 끝')
    expect(cellsText([{ x: 0, y: 0 }])).toBe('가로 1, 세로 1')
  })
})

describe('Codex #10 N2: lines are never dropped; warnings first', () => {
  it('nextLines picks the most urgent three and keeps the rest for later', () => {
    const q = [1, 1, 2, 1, 3].map((priority, i) => ({ tick: i, text: `l${i}`, priority }))
    const a = nextLines(q)
    expect(a.lines).toEqual(['l0', 'l2', 'l4'])
    const b = nextLines(a.rest)
    expect(b.lines).toEqual(['l1', 'l3'])
    expect(b.rest).toEqual([])
  })
})
