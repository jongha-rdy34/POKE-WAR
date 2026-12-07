/**
 * SPEC damage formula (simplified original):
 *   ((2L/5 + 2) × power × A/D / 50 + 2) × STAB × type × modifier × roll, floored, min 1.
 * `type` is the compressed multiplier (SPEC-delta-playtest1 R5): no immunity, the floor is 0.25.
 * `modifier` is the caller's product of role × tactic × commander × area multipliers.
 */
import type { BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'
import { int, type Draw, type RngState } from '../../core/rng.ts'
import type { Stats } from '../roster/stats.ts'
import { effectiveness } from './type-chart.ts'

/** Default only; the battle engine passes balance.battle.stab. */
export const STAB = 1.5

export interface DamageInput {
  level: number
  attackerTypes: readonly PokemonType[]
  attackerStats: Stats
  defenderTypes: readonly PokemonType[]
  defenderStats: Stats
  move: BattleMove
  modifier: number
  /** Random factor in [rollMin, 1]. */
  roll: number
  stab?: number
}

export function computeDamage(i: DamageInput): { amount: number; effectiveness: number } {
  // Phase 15 T4 (Judgment): no type chart at all.
  const eff = i.move.effect?.ignoreTypes ? 1 : effectiveness(i.move.type, i.defenderTypes)
  if (i.move.power <= 0) return { amount: 0, effectiveness: eff }
  const physical = i.move.damageClass === 'physical'
  const a = physical ? i.attackerStats.attack : i.attackerStats.spAttack
  const d = physical ? i.defenderStats.defense : i.defenderStats.spDefense
  const stab = i.attackerTypes.includes(i.move.type) ? (i.stab ?? STAB) : 1
  const base = ((2 * i.level) / 5 + 2) * i.move.power * (a / d) / 50 + 2
  return { amount: Math.max(1, Math.floor(base * stab * eff * i.modifier * i.roll)), effectiveness: eff }
}

/** Original-style roll: one of 16 steps 0.85, 0.86 … 1.00 (rollMin from balance). */
export function damageRoll(rng: RngState, rollMin = 0.85): Draw<number> {
  const r = int(rng, Math.round(rollMin * 100), 100)
  return { value: r.value / 100, rng: r.rng }
}
