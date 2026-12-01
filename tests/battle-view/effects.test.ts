import { describe, expect, it } from 'vitest'
import { effectKind, TYPE_COLORS, TYPE_SHAPES } from '../../src/battle-view/effects/kinds.ts'
import { MAX_PARTICLES, particlesFor, perEffectBudget } from '../../src/battle-view/effects/particles.ts'
import { TYPES } from '../../src/content/schema.ts'

const from = { x: 1, y: 1 }
const to = { x: 6, y: 3 }

describe('effect kinds', () => {
  it('melee → strike, area → burst, ranged → projectile', () => {
    expect(effectKind({ range: 1, area: false })).toBe('strike')
    expect(effectKind({ range: 4, area: false })).toBe('projectile')
    expect(effectKind({ range: 3, area: true })).toBe('burst')
  })
  it('every type has a colour and a shape', () => {
    for (const t of TYPES) {
      expect(TYPE_COLORS[t]).toBeTypeOf('number')
      expect(TYPE_SHAPES[t]).toBeTypeOf('string')
    }
  })
})

describe('particles', () => {
  it('all 3 kinds × 18 types produce particles at mid-progress', () => {
    for (const kind of ['strike', 'projectile', 'burst'] as const) {
      for (const t of TYPES) {
        const ps = particlesFor({ kind, shape: TYPE_SHAPES[t], from, to, progress: 0.5, cell: 64, seed: 3 }, 40)
        expect(ps.length, `${kind}/${t}`).toBeGreaterThan(0)
      }
    }
  })

  it('never exceeds the global particle cap, however many effects are active', () => {
    for (const active of [1, 5, 20, 100, 400]) {
      const budget = perEffectBudget(active)
      let total = 0
      for (let i = 0; i < active; i++) total += particlesFor({ kind: 'burst', shape: 'star', from, to, progress: 0.3, cell: 64, seed: i }, budget).length
      expect(total, `${active} effects`).toBeLessThanOrEqual(MAX_PARTICLES)
    }
  })

  it('is deterministic (no Math.random) for the same seed', () => {
    const a = particlesFor({ kind: 'projectile', shape: 'leaf', from, to, progress: 0.4, cell: 64, seed: 9 }, 20)
    const b = particlesFor({ kind: 'projectile', shape: 'leaf', from, to, progress: 0.4, cell: 64, seed: 9 }, 20)
    expect(a).toEqual(b)
  })
})
