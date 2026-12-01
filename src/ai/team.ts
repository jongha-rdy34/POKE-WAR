/** Team, tactic and prediction helpers shared by the league, quest and military domains (A3, A4, A5). */
import type { ContentPack } from '../content/load.ts'
import { battleMove, movesForSpecies } from '../content/moves.ts'
import type { BattleKind, BattleTactic, DeployOrder, PokemonInstance } from '../core/types.ts'
import { planFormation } from '../systems/battle/formation.ts'
import { effectiveness } from '../systems/battle/type-chart.ts'
import type { BattleSetup } from '../systems/battle/types.ts'
import { estimateBattle, predictBattle, type MockBudget } from './strength.ts'
import { byId } from './util.ts'

export const TACTICS: BattleTactic[] = ['aggressive', 'type-advantage', 'defensive']

/** Mean (over opponents) of the best effectiveness among the species' move types. */
export function matchup(species: string, opponents: readonly string[], content: ContentPack): number {
  if (!opponents.length) return 1
  const types = movesForSpecies(content.species[species]!, content).map(id => battleMove(content.moves[id]!, content).type)
  return opponents.reduce((a, o) => a + Math.max(0, ...types.map(t => effectiveness(t, content.species[o]!.types))), 0) / opponents.length
}

/**
 * A5: the `n` members to field from `pool` (strongest first), nudged toward good type matchups
 * against `opponents` and away from stacking one primary type.
 */
export function pickTeam(pool: readonly PokemonInstance[], n: number, opponents: readonly string[], content: ContentPack): PokemonInstance[] {
  const scored = [...pool].sort((a, b) => b.level - a.level || byId(a.id, b.id)).slice(0, n + 4)
    .map(p => ({ p, score: p.level * (0.85 + 0.15 * Math.min(2, matchup(p.species, opponents, content))) }))
    .sort((a, b) => b.score - a.score || byId(a.p.id, b.p.id))
  const out: PokemonInstance[] = []
  const perType = new Map<string, number>()
  const cap = Math.max(2, Math.ceil(n / 3))
  for (const pass of [true, false]) {
    for (const { p } of scored) {
      if (out.length >= n || out.includes(p)) continue
      const t = content.species[p.species]!.types[0]!
      if (pass && (perType.get(t) ?? 0) >= cap) continue
      out.push(p)
      perType.set(t, (perType.get(t) ?? 0) + 1)
    }
  }
  return out
}

export function ordersFor(team: readonly PokemonInstance[], kind: BattleKind, content: ContentPack): DeployOrder[] {
  return planFormation(team.map(p => ({ pokemonId: p.id, species: p.species })), 'attacker', kind, content)
}

/**
 * Best tactic by the closed-form estimate; then one prediction (with an optional mock run).
 * `cautious` (A7b): the mock run may lower the chance but never raise it above the estimate.
 */
export function bestPlan(build: (tactic: BattleTactic) => BattleSetup, content: ContentPack, seed: number, budget?: MockBudget, cautious = false): { tactic: BattleTactic; p: number } {
  let best = { tactic: TACTICS[0]!, p: -1 }
  for (const t of TACTICS) {
    const p = estimateBattle(build(t), content).p
    if (p > best.p) best = { tactic: t, p }
  }
  const p = predictBattle(build(best.tactic), content, seed, budget).p
  return { tactic: best.tactic, p: cautious ? Math.min(best.p, p) : p }
}
