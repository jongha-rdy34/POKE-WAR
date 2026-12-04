import assert from 'node:assert/strict'
import { formationBench } from '../../../scripts/lib/formation-bench.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng, next } from '../../../src/core/rng.ts'

const content = parseContentPack(readContentDir('content'))
const trials = 300
for (const kind of ['war', 'league'] as const) {
  const byVariant = new Map<string, number[]>()
  const drawsPerTrial = 4 * content.balance.battle.grids[kind]!.maxUnits + 1
  let rng = createRng(42)
  for (let trial = 0; trial < trials; trial++) {
    const rows = formationBench(content, rng, 1, kind)
    const baseline = rows.find(row => row.id === 'recommended')!.wins
    for (const row of rows) {
      const deltas = byVariant.get(row.id) ?? []
      deltas.push(row.wins - baseline)
      byVariant.set(row.id, deltas)
    }
    // Two lineups, then a cell and role per attacker, then the shared battle seed.
    for (let draw = 0; draw < drawsPerTrial; draw++) rng = next(rng).rng
  }
  const report = formationBench(content, createRng(42), trials, kind)
  const fmt = (x: number) => (100 * x).toFixed(2)
  const rows = Object.fromEntries([...byVariant].map(([variant, deltas]) => {
    const mean = deltas.reduce((sum, d) => sum + d, 0) / trials
    assert(Math.abs(mean - report.find(row => row.id === variant)!.delta) < 1e-12, 'trial split must reproduce the published aggregate')
    const variance = deltas.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (trials - 1)
    const ci = 1.96 * Math.sqrt(variance / trials)
    return [variant, { deltaPt: fmt(mean), ciLowPt: fmt(mean - ci), ciHighPt: fmt(mean + ci) }]
  }))
  console.log(kind, 'paired pointwise normal-approximation 95% intervals in percentage points')
  console.table(rows)
}
