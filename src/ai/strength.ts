/**
 * AI-2 strength evaluation (plan-phase6 A3).
 *  - estimateBattle: closed form, no RNG. Each unit's expected damage per tick against the
 *    other side (best move per target, averaged over targets; the same multipliers as the battle
 *    engine: roles, tactics, commander, range band, STAB, type, accuracy, mean roll) → each side's
 *    "kill speed" (Σ dps / Σ enemy HP). A short-reach unit with the hold role counts at
 *    balance.ai.holdMeleeFactor (it waits near its own lines). Square-law ratio r = kill speed A / kill speed D,
 *    p = 1 / (1 + r^-k) (k = balance.ai.sharpness). A side that cannot hurt the other loses
 *    (the time-limit tie goes to the defender).
 *  - predictBattle: the estimate, plus one real simulateBattle run on a separate seed when the
 *    estimate is uncertain (balance.ai.mockBand) and the per-turn budget allows. The run's
 *    outcome is averaged with the estimate; nothing it does is kept in the game state.
 */
import type { ContentPack } from '../content/load.ts'
import { battleMove, movesForSpecies } from '../content/moves.ts'
import { createRng } from '../core/rng.ts'
import { computeDamage } from '../systems/battle/damage.ts'
import { rangeBand, simulateBattle } from '../systems/battle/simulate.ts'
import type { BattleSetup, BattleSide, BattleUnitSetup } from '../systems/battle/types.ts'
import { computeStats } from '../systems/roster/stats.ts'

interface Fighter { types: readonly string[]; stats: ReturnType<typeof computeStats>; level: number; hp: number; role: BattleUnitSetup['role']; champion: boolean; species: string; reach: number }

function fighters(side: BattleSide, content: ContentPack): Fighter[] {
  return side.units.filter(u => u.hp > 0).map(u => {
    const sp = content.species[u.species]!
    const reach = Math.max(0, ...movesForSpecies(sp, content, !!u.champion).map(id => battleMove(content.moves[id]!, content).range))
    return { types: sp.types, stats: computeStats(sp, u.level, content.balance), level: u.level, hp: u.hp, role: u.role, champion: !!u.champion, species: u.species, reach }
  })
}

/** Expected damage per tick of `u` against `t`, its best move. */
function dpt(u: Fighter, mine: BattleSide, t: Fighter, theirs: BattleSide, content: ContentPack): number {
  const B = content.balance.battle
  let best = 0
  for (const id of movesForSpecies(content.species[u.species]!, content, u.champion)) {
    const move = battleMove(content.moves[id]!, content)
    const modifier = B.roles[u.role]!.dealt * B.tactics[mine.tactic]!.dealt * mine.modifiers.damageDealt * (1 + (mine.modifiers.typePower?.[move.type] ?? 0))
      * B.roles[t.role]!.taken * B.tactics[theirs.tactic]!.taken * theirs.modifiers.damageTaken * B.damageScale * B.rangeBand[rangeBand(move.range, content)]
    const dmg = computeDamage({ level: u.level, attackerTypes: u.types as never, attackerStats: u.stats, defenderTypes: t.types as never, defenderStats: t.stats, move, modifier, roll: (1 + B.rollMin) / 2, stab: B.stab }).amount
    const hit = B.useAccuracy && move.accuracy !== null ? move.accuracy / 100 : 1
    best = Math.max(best, (dmg * hit) / move.cooldownTicks)
  }
  return best
}

export interface Estimate {
  /** Attacker's win chance in [0, 1]. */
  p: number
  /** Attacker kill speed / defender kill speed (∞ when the defender cannot hurt the attacker). */
  ratio: number
}

export function estimateBattle(setup: BattleSetup, content: ContentPack): Estimate {
  const A = fighters(setup.attacker, content)
  const D = fighters(setup.defender, content)
  if (A.length === 0) return { p: 0, ratio: 0 }
  // A short-reach unit told to hold stays near its own lines and rarely gets to strike.
  const engage = (u: Fighter) => (u.role === 'hold' && u.reach < content.balance.moves.range.long ? content.balance.ai.holdMeleeFactor : 1)
  if (D.length === 0) return { p: 1, ratio: Infinity }
  const side = (us: Fighter[], mine: BattleSide, them: Fighter[], theirs: BattleSide) =>
    us.reduce((sum, u) => sum + engage(u) * them.reduce((a, t) => a + dpt(u, mine, t, theirs, content), 0) / them.length, 0)
  const hpA = A.reduce((a, u) => a + u.hp, 0)
  const hpD = D.reduce((a, u) => a + u.hp, 0)
  const killA = side(A, setup.attacker, D, setup.defender) / hpD
  const killD = side(D, setup.defender, A, setup.attacker) / hpA
  if (killA === 0) return { p: 0, ratio: 0 }
  if (killD === 0) return { p: 1, ratio: Infinity }
  const ratio = killA / killD
  const k = content.balance.ai.sharpness
  return { p: 1 / (1 + ratio ** -k), ratio }
}

/** Mutable per-turn budget of real mock runs (A3: 50ms budget). */
export interface MockBudget { left: number }

export interface Prediction extends Estimate { mocked: boolean }

/**
 * Estimate, refined by one real battle run when uncertain. `seed` must not come from the game's
 * RNG (A9: the AI never peeks at hidden rolls); callers pass a hash of public facts.
 */
export function predictBattle(setup: BattleSetup, content: ContentPack, seed: number, budget?: MockBudget): Prediction {
  const est = estimateBattle(setup, content)
  const [lo, hi] = content.balance.ai.mockBand
  if (!budget || budget.left <= 0 || est.p < lo || est.p > hi) return { ...est, mocked: false }
  budget.left--
  const won = simulateBattle(setup, createRng(seed), content).log.result.winner === 'attacker'
  return { ...est, p: (est.p + (won ? 1 : 0)) / 2, mocked: true }
}

/** FNV-style hash of public strings (deterministic seeds for predictBattle). */
export function publicSeed(...parts: (string | number)[]): number {
  let h = 2166136261
  for (const p of parts) for (const c of String(p)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return h
}
