/** Battle benchmarks (Node): timing, time-limit rate, length, physical vs special. */
import type { ContentPack } from '../../src/content/load.ts'
import type { RngState } from '../../src/core/rng.ts'
import { randomSetup, speciesPool } from '../../src/systems/battle/sample.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleSetup } from '../../src/systems/battle/types.ts'

export { randomSetup, speciesPool }

export interface BenchResult {
  battles: number
  msAvg: number
  msMax: number
  timeLimitRate: number
  avgTicks: number
  attackerWinRate: number
}

export function bench(content: ContentPack, rng0: RngState, kind: BattleSetup['kind'], n: number): BenchResult {
  const pool = speciesPool(content, 'any')
  let rng = rng0
  const ms: number[] = []
  let timeLimit = 0
  let ticks = 0
  let attackerWins = 0
  for (let i = 0; i < n; i++) {
    const r = randomSetup(rng, content, kind, pool, pool)
    const t0 = performance.now()
    const out = simulateBattle(r.setup, r.rng, content)
    ms.push(performance.now() - t0)
    rng = out.rng
    if (out.log.result.reason === 'time-limit') timeLimit++
    if (out.log.result.winner === 'attacker') attackerWins++
    ticks += out.log.result.ticks
  }
  return {
    battles: n,
    msAvg: ms.reduce((a, b) => a + b, 0) / n,
    msMax: Math.max(...ms),
    timeLimitRate: timeLimit / n,
    avgTicks: ticks / n,
    attackerWinRate: attackerWins / n,
  }
}

/** Physical-only vs special-only armies; sides alternate so the defender tie-break cancels out. */
export function physicalVsSpecial(content: ContentPack, rng0: RngState, n: number): { physicalWinRate: number; physicalSpecies: number; specialSpecies: number } {
  const phys = speciesPool(content, 'physical')
  const spec = speciesPool(content, 'special')
  let rng = rng0
  let physWins = 0
  for (let i = 0; i < n; i++) {
    const physAttacks = i % 2 === 0
    const r = randomSetup(rng, content, 'war', physAttacks ? phys : spec, physAttacks ? spec : phys)
    const out = simulateBattle(r.setup, r.rng, content)
    rng = out.rng
    const winner = out.log.result.winner
    if ((winner === 'attacker') === physAttacks) physWins++
  }
  return { physicalWinRate: physWins / n, physicalSpecies: phys.length, specialSpecies: spec.length }
}
