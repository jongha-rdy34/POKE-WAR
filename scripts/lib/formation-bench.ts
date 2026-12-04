/**
 * X1 (SPEC-delta-playtest3 D5, plan-phase8 8X): does the formation and tactic change the outcome?
 * Each trial fixes both teams (species drawn from the non-legendary pool, every pokemon at one
 * level) and the defender (recommended formation, aggressive). Only the attacker's placement,
 * roles and tactic change between variants, and every variant of a trial uses the same battle seed
 * (common random numbers), so a difference in win rate comes from the choice alone.
 */
import type { ContentPack } from '../../src/content/load.ts'
import { createRng, int, pick, type RngState } from '../../src/core/rng.ts'
import type { BattleKind, BattleRole, BattleTactic, DeployOrder } from '../../src/core/types.ts'
import { counterRoles, planFormation } from '../../src/systems/battle/formation.ts'
import { speciesPool } from '../../src/systems/battle/sample.ts'
import { simulateBattle } from '../../src/systems/battle/simulate.ts'
import type { BattleSide, BattleUnitSetup, Side } from '../../src/systems/battle/types.ts'
import { computeStats } from '../../src/systems/roster/stats.ts'

export interface Variant { id: string; label: string }
export const VARIANTS: Variant[] = [
  { id: 'recommended', label: '추천 진형 · 공격적 (기준)' },
  { id: 'counter', label: '상대 맞춤 추천 · 공격적' },
  { id: 'random', label: '무작위 칸·역할 · 공격적' },
  { id: 'reversed', label: '역할 반전(돌격↔후방) · 공격적' },
  { id: 'all-assault', label: '전원 돌격 · 공격적' },
  { id: 'all-rear', label: '전원 후방 · 공격적' },
  { id: 'defensive', label: '추천 진형 · 방어적' },
  { id: 'type-advantage', label: '추천 진형 · 상성 우선' },
  { id: 'preserve', label: '추천 진형 · 체력 보존' },
]

/** `ci95`: half-width of the 95% interval of the paired difference to the baseline (per-trial win − baseline win; Codex #6-5). */
export interface FormationBenchRow { id: string; label: string; wins: number; battles: number; winRate: number; delta: number; ci95: number }

function units(orders: DeployOrder[], species: Record<string, string>, level: number, content: ContentPack): BattleUnitSetup[] {
  return orders.map(o => ({ pokemonId: o.pokemonId, species: species[o.pokemonId]!, level, hp: computeStats(content.species[species[o.pokemonId]!]!, level, content.balance).hp, role: o.role, cell: o.cell }))
}

const side = (tactic: BattleTactic, u: BattleUnitSetup[]): BattleSide => ({ faction: null, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units: u })
const FLIP: Record<BattleRole, BattleRole> = { assault: 'rear', hold: 'hold', rear: 'assault' }

export function formationBench(content: ContentPack, rng0: RngState, trials: number, kind: BattleKind = 'war', level = 40): FormationBenchRow[] {
  const g = content.balance.battle.grids[kind]!
  const pool = speciesPool(content, 'any')
  const wins: Record<string, number> = Object.fromEntries(VARIANTS.map(v => [v.id, 0]))
  const won: Record<string, number[]> = Object.fromEntries(VARIANTS.map(v => [v.id, []]))
  let rng = rng0
  for (let t = 0; t < trials; t++) {
    const species: Record<string, string> = {}
    const team = (s: Side) => Array.from({ length: g.maxUnits }, (_, i) => {
      const p = pick(rng, pool); rng = p.rng
      species[`${s}-${i}`] = p.value
      return { pokemonId: `${s}-${i}`, species: p.value }
    })
    const att = team('attacker')
    const def = team('defender')
    const defender = side('aggressive', units(planFormation(def, 'defender', kind, content), species, level, content))
    const rec = planFormation(att, 'attacker', kind, content)
    // Random placement: shuffled deploy cells and random roles.
    const cells: DeployOrder['cell'][] = []
    for (let x = 0; x < g.deployColumns; x++) for (let y = 0; y < g.height; y++) cells.push({ x, y })
    const random: DeployOrder[] = att.map(m => {
      const c = int(rng, 0, cells.length - 1); rng = c.rng
      const r = pick(rng, ['assault', 'hold', 'rear'] as BattleRole[]); rng = r.rng
      return { pokemonId: m.pokemonId, role: r.value, cell: cells.splice(c.value, 1)[0]! }
    })
    const allRole = (role: BattleRole) => planFormation(att, 'attacker', kind, content, Object.fromEntries(att.map(m => [m.pokemonId, role])))
    const reversed = planFormation(att, 'attacker', kind, content, Object.fromEntries(rec.map(o => [o.pokemonId, FLIP[o.role]])))
    const seed = int(rng, 0, 2 ** 31 - 1); rng = seed.rng
    const plan: Record<string, { orders: DeployOrder[]; tactic: BattleTactic }> = {
      recommended: { orders: rec, tactic: 'aggressive' },
      counter: { orders: planFormation(att, 'attacker', kind, content, counterRoles(att, def.map(d => d.species), content)), tactic: 'aggressive' },
      random: { orders: random, tactic: 'aggressive' },
      reversed: { orders: reversed, tactic: 'aggressive' },
      'all-assault': { orders: allRole('assault'), tactic: 'aggressive' },
      'all-rear': { orders: allRole('rear'), tactic: 'aggressive' },
      defensive: { orders: rec, tactic: 'defensive' },
      'type-advantage': { orders: rec, tactic: 'type-advantage' },
      preserve: { orders: rec, tactic: 'preserve' },
    }
    for (const v of VARIANTS) {
      const p = plan[v.id]!
      const out = simulateBattle({ kind, attacker: side(p.tactic, units(p.orders, species, level, content)), defender }, createRng(seed.value), content)
      const w = out.log.result.winner === 'attacker' ? 1 : 0
      wins[v.id]! += w
      won[v.id]!.push(w)
    }
  }
  const base = won.recommended!
  return VARIANTS.map(v => {
    const d = won[v.id]!.map((w, i) => w - base[i]!)
    const mean = d.reduce((a, x) => a + x, 0) / trials
    const sd = Math.sqrt(d.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, trials - 1))
    return { id: v.id, label: v.label, wins: wins[v.id]!, battles: trials, winRate: wins[v.id]! / trials, delta: mean, ci95: (1.96 * sd) / Math.sqrt(trials) }
  })
}
