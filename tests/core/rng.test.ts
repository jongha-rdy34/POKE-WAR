import { describe, expect, it } from 'vitest'
import { chance, createRng, int, next, pick, weighted, type RngState } from '../../src/core/rng.ts'

function take(state: RngState, n: number): { values: number[]; state: RngState } {
  const values: number[] = []
  let s = state
  for (let i = 0; i < n; i++) {
    const r = next(s)
    values.push(r.value)
    s = r.rng
  }
  return { values, state: s }
}

describe('rng', () => {
  it('same seed gives the same sequence', () => {
    expect(take(createRng(42), 20).values).toEqual(take(createRng(42), 20).values)
  })

  it('different seeds diverge', () => {
    expect(take(createRng(1), 5).values).not.toEqual(take(createRng(2), 5).values)
  })

  it('values are in [0, 1)', () => {
    for (const v of take(createRng(7), 1000).values) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('is pure: calling next twice on the same state returns the same value', () => {
    const s = createRng(3)
    expect(next(s).value).toBe(next(s).value)
  })

  it('state survives JSON round trip and continues identically', () => {
    const first = take(createRng(99), 10)
    const restored = JSON.parse(JSON.stringify(first.state)) as RngState
    expect(take(restored, 10).values).toEqual(take(first.state, 10).values)
  })

  it('int(min,max) is inclusive and covers the range', () => {
    let s = createRng(5)
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) {
      const r = int(s, 1, 6)
      s = r.rng
      expect(r.value).toBeGreaterThanOrEqual(1)
      expect(r.value).toBeLessThanOrEqual(6)
      seen.add(r.value)
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('chance(p) respects edges and rough frequency', () => {
    let s = createRng(11)
    let hits = 0
    for (let i = 0; i < 10000; i++) {
      const r = chance(s, 0.3)
      s = r.rng
      if (r.value) hits++
    }
    expect(hits / 10000).toBeGreaterThan(0.27)
    expect(hits / 10000).toBeLessThan(0.33)
    expect(chance(createRng(1), 0).value).toBe(false)
    expect(chance(createRng(1), 1).value).toBe(true)
  })

  it('pick returns an element; throws on empty', () => {
    const arr = ['a', 'b', 'c']
    expect(arr).toContain(pick(createRng(1), arr).value)
    expect(() => pick(createRng(1), [])).toThrow()
  })

  it('weighted follows weights and never picks zero weight', () => {
    let s = createRng(13)
    const counts: Record<string, number> = { a: 0, b: 0, z: 0 }
    const table = [
      { item: 'a', weight: 3 },
      { item: 'b', weight: 1 },
      { item: 'z', weight: 0 },
    ]
    for (let i = 0; i < 8000; i++) {
      const r = weighted(s, table)
      s = r.rng
      counts[r.value]!++
    }
    expect(counts.z).toBe(0)
    expect(counts.a! / counts.b!).toBeGreaterThan(2.6)
    expect(counts.a! / counts.b!).toBeLessThan(3.4)
    expect(() => weighted(createRng(1), [{ item: 'x', weight: 0 }])).toThrow()
  })
})
