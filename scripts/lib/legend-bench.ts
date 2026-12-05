/**
 * Legend A/B bench (phase 12 L4/L5, design 10 C risk 1): how much a legend and its signature moves
 * change a 10:10 war. Per trial both teams are drawn from the non-legendary pool at one level; the
 * attacker's first member is then (a) another common pokemon, (b) the legend with its ordinary
 * moves, (c) the legend with its signature moves. All three use the same battle seed (paired), so
 * the differences come from the legend and its moves alone.
 */
import type { ContentPack } from '../../src/content/load.ts'
import { createRng, int, pick, type RngState } from '../../src/core/rng.ts'
import type { DeployOrder } from '../../src/core/types.ts'
import { planFormation } from '../../src/systems/battle/formation.ts'
import { speciesPool } from '../../src/systems/battle/sample.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleSide, BattleUnitSetup } from '../../src/systems/battle/types.ts'
import { computeStats } from '../../src/systems/roster/stats.ts'
import { estimateBattle } from '../../src/ai/strength.ts'

export interface LegendBenchRow { legend: string; trials: number; without: number; plain: number; moves: number; legendDelta: number; legendCi: number; movesDelta: number; movesCi: number
  /** AI estimate (phase 12 L6) right about the signature-move battles; `naive`: the estimate that ignores the signature moves. */
  accuracy: number; naive: number }

const paired = (a: number[], b: number[]) => {
  const d = a.map((x, i) => x - b[i]!)
  const mean = d.reduce((s, x) => s + x, 0) / d.length
  const sd = Math.sqrt(d.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, d.length - 1))
  return { mean, ci: (1.96 * sd) / Math.sqrt(d.length) }
}

export function legendBench(content: ContentPack, rng0: RngState, trials: number, level = 50): LegendBenchRow[] {
  const kind = 'war' as const
  const g = content.balance.battle.grids[kind]!
  const pool = speciesPool(content, 'any')
  const plainContent = (legend: string): ContentPack => ({ ...content, legendMoves: Object.fromEntries(Object.entries(content.legendMoves).filter(([k]) => k !== legend)) })
  const units = (orders: DeployOrder[], species: Record<string, string>): BattleUnitSetup[] =>
    orders.map(o => ({ pokemonId: o.pokemonId, species: species[o.pokemonId]!, level, hp: computeStats(content.species[species[o.pokemonId]!]!, level, content.balance).hp, role: o.role, cell: o.cell }))
  const side = (u: BattleUnitSetup[]): BattleSide => ({ faction: null, commander: null, tactic: 'aggressive', modifiers: { damageDealt: 1, damageTaken: 1 }, units: u })
  const rows: LegendBenchRow[] = []
  let rng = rng0
  for (const legend of Object.keys(content.legendMoves).sort()) {
    const plain = plainContent(legend)
    const res = { without: [] as number[], plain: [] as number[], moves: [] as number[] }
    const right: number[] = []
    const naive: number[] = []
    for (let t = 0; t < trials; t++) {
      const species: Record<string, string> = {}
      const team = (s: string) => Array.from({ length: g.maxUnits }, (_, i) => {
        const p = pick(rng, pool); rng = p.rng
        species[`${s}-${i}`] = p.value
        return { pokemonId: `${s}-${i}`, species: p.value }
      })
      const att = team('attacker')
      const def = team('defender')
      const defender = side(units(planFormation(def, 'defender', kind, content), species))
      const seed = int(rng, 0, 2 ** 31 - 1); rng = seed.rng
      const run = (members: { pokemonId: string; species: string }[], c: ContentPack, judge = false) => {
        const sp = { ...species, ...Object.fromEntries(members.map(m => [m.pokemonId, m.species])) }
        const setup = { kind, attacker: side(units(planFormation(members, 'attacker', kind, c), sp)), defender }
        const won = simulateBattle(setup, createRng(seed.value), c).log.result.winner === 'attacker' ? 1 : 0
        if (judge) {
          right.push((estimateBattle(setup, c).p >= 0.5 ? 1 : 0) === won ? 1 : 0)
          naive.push((estimateBattle(setup, plain).p >= 0.5 ? 1 : 0) === won ? 1 : 0)
        }
        return won
      }
      const withLegend = [{ pokemonId: 'attacker-0', species: legend }, ...att.slice(1)]
      res.without.push(run(att, content))
      res.plain.push(run(withLegend, plain))
      res.moves.push(run(withLegend, content, true))
    }
    const rate = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const l = paired(res.plain, res.without)
    const m = paired(res.moves, res.plain)
    rows.push({ legend, trials, without: rate(res.without), plain: rate(res.plain), moves: rate(res.moves), legendDelta: l.mean, legendCi: l.ci, movesDelta: m.mean, movesCi: m.ci, accuracy: rate(right), naive: rate(naive) })
  }
  return rows
}
