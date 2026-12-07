/**
 * playtest-7 C6 replays, hardened (Codex #10 I1/I2, R10).
 *  - A replay is fought again with today's engine from its setup and starting RNG. Saves are
 *    untrusted: `replayProblem` refuses what the engine or the rules would not have produced, so a
 *    bad replay is dropped on load and never reaches the battle screen.
 *  - New replays also keep the original result (winner, ticks, a digest of the battle log); when the
 *    re-run differs (rules changed since), the screen says so.
 */
import type { ContentPack } from '../../content/load.ts'
import type { BattleReplay } from '../../core/types.ts'
import { BattleSetupError, simulateBattle, setupProblem } from './simulate.ts'
import type { BattleLog } from './types.ts'

/** Bounds a real setup stays within: faction multipliers are products of a few small bonuses. */
const MOD_MIN = 0.1
const MOD_MAX = 5
const TYPE_POWER_MAX = 2

/** 32-bit FNV-1a of a string, as 8 hex digits (stable in Node and browsers). */
export function digest(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

export function replayResult(log: BattleLog): NonNullable<BattleReplay['result']> {
  return { winner: log.result.winner, ticks: log.result.ticks, hash: digest(JSON.stringify(log.events)) }
}

/** Why this replay cannot be fought again, or null. */
export function replayProblem(r: BattleReplay, content: ContentPack): string | null {
  const s = r.setup
  if (s.kind !== 'war') return `replays are war battles, not ${s.kind}`
  const factions = new Set(content.regions.map(x => x.id))
  for (const side of [s.attacker, s.defender]) {
    if (side.faction !== null && !factions.has(side.faction)) return `unknown faction "${side.faction}"`
    const m = side.modifiers
    for (const v of [m.damageDealt, m.damageTaken]) if (!(v >= MOD_MIN && v <= MOD_MAX)) return `modifier ${v} out of range`
    for (const v of Object.values(m.typePower ?? {})) if (!(Math.abs(v ?? 0) <= TYPE_POWER_MAX)) return `type power ${v} out of range`
    for (const u of side.units) if (!Number.isInteger(u.level) || u.level < 1 || u.level > 100) return `level ${u.level} out of range`
  }
  return setupProblem(s, content)
}

export type ReplayCheck = { ok: false; problem: string } | { ok: true; log: BattleLog; same: boolean | null }

/** Fights the replay again; `same` compares with the stored result (null: an older replay without one). */
export function replayCheck(r: BattleReplay, content: ContentPack): ReplayCheck {
  const problem = replayProblem(r, content)
  if (problem) return { ok: false, problem }
  try {
    const log = simulateBattle(r.setup, r.rng, content).log
    if (!r.result) return { ok: true, log, same: null }
    const now = replayResult(log)
    return { ok: true, log, same: now.winner === r.result.winner && now.ticks === r.result.ticks && now.hash === r.result.hash }
  } catch (e) {
    if (e instanceof BattleSetupError) return { ok: false, problem: e.message }
    throw e
  }
}
