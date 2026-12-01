/**
 * AI-2 report: how well the AI's battle prediction (src/ai/strength.ts) matches real outcomes.
 * Random battles (sample.ts) with the defender's levels shifted −12…+12 so lopsided fights appear.
 */
import type { ContentPack } from '../../src/content/load.ts'
import type { RngState } from '../../src/core/rng.ts'
import { estimateBattle, predictBattle } from '../../src/ai/strength.ts'
import { randomSetup, speciesPool } from '../../src/systems/battle/sample.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleKind } from '../../src/core/types.ts'

export interface AccuracyReport {
  kind: BattleKind
  battles: number
  /** Share of battles whose winner the plain estimate called (p ≥ 0.5 → attacker). */
  accuracy: number
  /** Mean squared error of p against the 0/1 outcome (0.25 = coin flip). */
  brier: number
  /** Same, with the one-run mock refinement inside the uncertain band (unlimited budget). */
  accuracyWithMock: number
  brierWithMock: number
  /** Calibration: predicted p bins → battles and actual attacker win rate. */
  bins: { range: string; n: number; actual: number }[]
}

export function aiAccuracy(content: ContentPack, rng0: RngState, kind: BattleKind, n: number): AccuracyReport {
  const pool = speciesPool(content, 'any')
  let rng = rng0
  const rows: { p: number; pm: number; win: number }[] = []
  for (let i = 0; i < n; i++) {
    const r = randomSetup(rng, content, kind, pool, pool)
    rng = r.rng
    const shift = ((i % 9) - 4) * 3
    const setup = { ...r.setup, defender: { ...r.setup.defender, units: r.setup.defender.units.map(u => ({ ...u, level: Math.max(5, Math.min(100, u.level + shift)) })) } }
    const p = estimateBattle(setup, content).p
    const pm = predictBattle(setup, content, 1000 + i, { left: 1 }).p
    const out = simulateBattle(setup, rng, content)
    rng = out.rng
    rows.push({ p, pm, win: out.log.result.winner === 'attacker' ? 1 : 0 })
  }
  const acc = (f: (r: (typeof rows)[number]) => number) => rows.filter(r => (f(r) >= 0.5 ? 1 : 0) === r.win).length / n
  const brier = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + (f(r) - r.win) ** 2, 0) / n
  const edges = [0, 0.2, 0.4, 0.6, 0.8, 1.0001]
  const bins = edges.slice(0, -1).map((lo, i) => {
    const inBin = rows.filter(r => r.p >= lo && r.p < edges[i + 1]!)
    return { range: `${lo.toFixed(1)}–${Math.min(1, edges[i + 1]!).toFixed(1)}`, n: inBin.length, actual: inBin.length ? inBin.reduce((a, r) => a + r.win, 0) / inBin.length : 0 }
  })
  return { kind, battles: n, accuracy: acc(r => r.p), brier: brier(r => r.p), accuracyWithMock: acc(r => r.pm), brierWithMock: brier(r => r.pm), bins }
}
