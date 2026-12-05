/**
 * AI-2 strength evaluation (plan-phase6 A3).
 *  - estimateBattle: closed form, no RNG. Each unit's expected damage per tick against the
 *    other side (best move per target, averaged over targets; the same multipliers as the battle
 *    engine: roles, tactics, commander, range band, STAB, type, accuracy, mean roll) → each side's
 *    "kill speed" (Σ dps / Σ enemy HP). A short-reach unit with the hold role counts at
 *    balance.ai.holdMeleeFactor (it waits near its own lines). Square-law ratio r = kill speed A / kill speed D,
 *    p = 1 / (1 + r^-k) (k = balance.ai.sharpness). A side that cannot hurt the other loses
 *    (the time-limit tie goes to the defender).
 *  - Legend signature moves (phase 12 L6): expected hits per use from the move's shape, channel
 *    hits, and two side effects — stun takes away a share of the other side's action time, heal
 *    gives back HP — approximated as changes to the kill speeds.
 *  - predictBattle: the estimate, plus one real simulateBattle run on a separate seed when the
 *    estimate is uncertain (balance.ai.mockBand) or a legend with signature moves fights, and the
 *    per-turn budget allows. The run's
 *    outcome is averaged with the estimate; nothing it does is kept in the game state.
 */
import type { ContentPack } from '../content/load.ts'
import { battleMovesFor, reachOf, type BattleMove } from '../content/moves.ts'
import { createRng } from '../core/rng.ts'
import { computeDamage } from '../systems/battle/damage.ts'
import { rangeBand, simulateBattle } from '../systems/battle/simulate.ts'
import type { BattleSetup, BattleSide, BattleUnitSetup } from '../systems/battle/types.ts'
import { computeStats } from '../systems/roster/stats.ts'

interface Fighter { types: readonly string[]; stats: ReturnType<typeof computeStats>; level: number; hp: number; role: BattleUnitSetup['role']; champion: boolean; species: string; reach: number }

function fighters(side: BattleSide, content: ContentPack): Fighter[] {
  return side.units.filter(u => u.hp > 0).map(u => {
    const sp = content.species[u.species]!
    const reach = Math.max(0, ...battleMovesFor(sp, content, !!u.champion).map(reachOf))
    return { types: sp.types, stats: computeStats(sp, u.level, content.balance), level: u.level, hp: u.hp, role: u.role, champion: !!u.champion, species: u.species, reach }
  })
}

/** Expected enemies hit per use of a move against `n` enemies (phase 12 L6; ordinary moves 1). */
export function expectedHits(move: BattleMove, n: number): number {
  const sh = move.effect?.shape
  const channel = move.effect?.channel?.hits ?? 1
  if (!sh || n <= 0) return n > 0 ? channel : 0
  const density = 0.15 // share of a shape's cells holding an enemy in a typical 10:10 melee
  const cells = sh.kind === 'self-square' || sh.kind === 'target-square' ? sh.size * sh.size
    : sh.kind === 'front-rect' || sh.kind === 'target-rect' ? sh.length * sh.width : 1
  const per = sh.kind === 'multi-target' ? Math.min(sh.count, n)
    : sh.kind === 'all-enemies' ? Math.min(sh.count ?? n, n)
    : sh.kind === 'line' ? Math.min(sh.pierce, 1 + 0.5 * (n - 1) * density * 4)
    : sh.kind === 'target-square' || sh.kind === 'target-rect' ? Math.min(n, 1 + (cells - 1) * density)
    : sh.kind === 'self-square' || sh.kind === 'front-rect' ? Math.min(n, Math.max(1, cells * density))
    : 1
  return per * channel
}

/** Share of the other side's action time taken away by stuns, and HP healed per tick (phase 12 L6). */
function support(us: Fighter[], them: Fighter[], content: ContentPack): { stun: number; healPerTick: number } {
  let stun = 0
  let healPerTick = 0
  for (const u of us) {
    for (const m of battleMovesFor(content.species[u.species]!, content, u.champion)) {
      const e = m.effect
      if (!e) continue
      if (e.stun && them.length) stun += (e.stun.ticks * Math.min(them.length, expectedHits(m, them.length))) / (m.cooldownTicks * them.length)
      if (e.heal) healPerTick += (e.heal.percent * computeStats(content.species[u.species]!, u.level, content.balance).hp * (e.heal.to === 'allies' ? 2 : 1)) / m.cooldownTicks
    }
  }
  return { stun: Math.min(0.5, stun), healPerTick }
}

/** Expected damage per tick of `u` against `t`, its best move. */
function dpt(u: Fighter, mine: BattleSide, t: Fighter, theirs: BattleSide, content: ContentPack, crowd = 1): number {
  const B = content.balance.battle
  let best = 0
  for (const move of battleMovesFor(content.species[u.species]!, content, u.champion)) {
    const modifier = B.roles[u.role]!.dealt * B.tactics[mine.tactic]!.dealt * mine.modifiers.damageDealt * (1 + (mine.modifiers.typePower?.[move.type] ?? 0))
      * B.roles[t.role]!.taken * B.tactics[theirs.tactic]!.taken * theirs.modifiers.damageTaken * B.damageScale * B.rangeBand[rangeBand(move.range, content)]
    const dmg = computeDamage({ level: u.level, attackerTypes: u.types as never, attackerStats: u.stats, defenderTypes: t.types as never, defenderStats: t.stats, move, modifier, roll: (1 + B.rollMin) / 2, stab: B.stab }).amount
    const hit = B.useAccuracy && move.accuracy !== null ? move.accuracy / 100 : 1
    best = Math.max(best, (dmg * hit * (move.effect ? expectedHits(move, crowd) : 1)) / move.cooldownTicks)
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
    us.reduce((sum, u) => sum + engage(u) * them.reduce((a, t) => a + dpt(u, mine, t, theirs, content, them.length), 0) / them.length, 0)
  const hpA = A.reduce((a, u) => a + u.hp, 0)
  const hpD = D.reduce((a, u) => a + u.hp, 0)
  const dmgA = side(A, setup.attacker, D, setup.defender)
  const dmgD = side(D, setup.defender, A, setup.attacker)
  // Stuns slow the other side; heals cancel part of the damage taken (never below half).
  const supA = support(A, D, content)
  const supD = support(D, A, content)
  const killA = (dmgA * (1 - supD.stun) * (1 - Math.min(0.5, dmgA > 0 ? supD.healPerTick / dmgA : 0))) / hpD
  const killD = (dmgD * (1 - supA.stun) * (1 - Math.min(0.5, dmgD > 0 ? supA.healPerTick / dmgD : 0))) / hpA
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
  // Phase 12 L6: signature moves are hard to estimate, so a legend fight gets the mock run first.
  const legend = [...setup.attacker.units, ...setup.defender.units].some(u => content.legendMoves[u.species])
  if (!budget || budget.left <= 0 || (!legend && (est.p < lo || est.p > hi))) return { ...est, mocked: false }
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
