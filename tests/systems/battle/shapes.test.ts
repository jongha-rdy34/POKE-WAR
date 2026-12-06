import { describe, expect, it } from 'vitest'
import { frontRect, ray, shapeCells, square } from '../../../src/systems/battle/shapes.ts'

const g = { width: 12, height: 6 }
const key = (cs: { x: number; y: number }[]) => cs.map(c => `${c.x},${c.y}`).sort()

describe('legend move shapes (phase 12 L3 P1/P9)', () => {
  it('odd squares are centred, even squares grow forward and down, both clipped', () => {
    expect(key(square({ x: 5, y: 2 }, 3, 1, g))).toEqual(key([4, 5, 6].flatMap(x => [1, 2, 3].map(y => ({ x, y })))))
    expect(key(square({ x: 5, y: 2 }, 2, 1, g))).toEqual(['5,2', '5,3', '6,2', '6,3'])
    expect(key(square({ x: 5, y: 2 }, 2, -1, g))).toEqual(['4,2', '4,3', '5,2', '5,3'])
    expect(square({ x: 0, y: 0 }, 3, 1, g)).toHaveLength(4)
    expect(square({ x: 5, y: 2 }, 5, 1, g)).toHaveLength(25)
  })

  it('front rectangles start in front of the user and face the enemy side', () => {
    // Groudon "front 3×5": 3 columns forward × 5 rows centred.
    const a = frontRect({ x: 3, y: 2 }, 3, 5, 1, g)
    expect(a).toHaveLength(15)
    expect(Math.min(...a.map(c => c.x))).toBe(4)
    expect(Math.max(...a.map(c => c.x))).toBe(6)
    expect([...new Set(a.map(c => c.y))].sort()).toEqual([0, 1, 2, 3, 4])
    // Defender faces −x; Kyogre "front 3×6" on a 6-row grid covers whole columns.
    const d = frontRect({ x: 8, y: 2 }, 3, 6, -1, g)
    expect(d).toHaveLength(18)
    expect([...new Set(d.map(c => c.x))].sort()).toEqual([5, 6, 7])
    // Even width: the extra row is below.
    expect([...new Set(frontRect({ x: 3, y: 2 }, 1, 2, 1, g).map(c => c.y))].sort()).toEqual([2, 3])
  })

  it('a line runs from the user through the target to the edge', () => {
    expect(key(ray({ x: 2, y: 2 }, { x: 4, y: 2 }, g))).toEqual(key([3, 4, 5, 6, 7, 8, 9, 10, 11].map(x => ({ x, y: 2 }))))
    const diag = ray({ x: 0, y: 0 }, { x: 2, y: 2 }, g)
    expect(diag.at(-1)).toEqual({ x: 5, y: 5 })
    expect(ray({ x: 1, y: 1 }, { x: 1, y: 1 }, g)).toEqual([])
  })

  it('shapeCells dispatches by kind; unit-based shapes are left to the engine', () => {
    expect(shapeCells({ kind: 'target-square', size: 3 }, { x: 0, y: 0 }, 'attacker', { x: 6, y: 3 }, g)).toHaveLength(9)
    expect(shapeCells({ kind: 'self-square', size: 3 }, { x: 6, y: 3 }, 'defender', null, g)).toHaveLength(9)
    expect(shapeCells({ kind: 'multi-target', count: 2 }, { x: 0, y: 0 }, 'attacker', { x: 3, y: 3 }, g)).toEqual([])
    // Registeel's guard: own column and both neighbours, full height.
    expect(shapeCells({ kind: 'self-columns', width: 3 }, { x: 4, y: 2 }, 'attacker', null, g)).toHaveLength(18)
    // Heat Wave "range 3, 2×3": from the target's cell 2 columns forward × 3 rows.
    expect(key(shapeCells({ kind: 'target-rect', length: 2, width: 3 }, { x: 2, y: 2 }, 'attacker', { x: 5, y: 2 }, g))).toEqual(['5,1', '5,2', '5,3', '6,1', '6,2', '6,3'])
    expect(shapeCells({ kind: 'single' }, { x: 0, y: 0 }, 'attacker', { x: 3, y: 3 }, g)).toEqual([{ x: 3, y: 3 }])
  })
})
