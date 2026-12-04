import { describe, expect, it } from 'vitest'
import { formationBench, VARIANTS } from '../scripts/lib/formation-bench.ts'
import { createRng } from '../src/core/rng.ts'
import { miniPack } from './helpers.ts'

describe('X1 formation / tactic A/B bench (playtest-3 D5)', () => {
  it('runs every variant on the same trials, deterministically, against the recommended baseline', () => {
    const a = formationBench(miniPack(), createRng(3), 6, 'league')
    expect(a.map(r => r.id)).toEqual(VARIANTS.map(v => v.id))
    expect(a.every(r => r.battles === 6 && r.winRate >= 0 && r.winRate <= 1)).toBe(true)
    expect(a[0]!.delta).toBe(0)
    expect(formationBench(miniPack(), createRng(3), 6, 'league')).toEqual(a)
  }, 30_000)
})
