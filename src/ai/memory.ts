/**
 * What the AI remembers, read back from the public game log (no extra save state):
 *  - A7b losing streaks per battle class: lossStreak (2) losses in a row raise that class's win
 *    threshold by cautiousBonus (war 0.6 → 0.75), each further loss by cautiousBonus again, until
 *    a win; for cooldownMonths × that step after the latest loss the class is not fought at all
 *    (the planner turns to reinforcement instead). While cautious, a lucky mock run cannot lift
 *    the closed-form estimate (team.ts bestPlan).
 *  - A7c recent investments: upgrades of the same building / node in the last investWindow months.
 */
import type { ContentPack } from '../content/load.ts'
import type { FactionId, GameState } from '../core/types.ts'

export type BattleClass = 'gym' | 'league' | 'boss' | 'war'

type Outcome = { turn: number; cls: BattleClass; won: boolean }
/** Outcomes per log array (logs are append-only and replaced on change, so the array is the key). */
const cache = new WeakMap<GameState['log'], Map<FactionId, Outcome[]>>()

export function outcomes(s: GameState, faction: FactionId): Outcome[] {
  let byFaction = cache.get(s.log)
  if (!byFaction) cache.set(s.log, (byFaction = new Map()))
  const hit = byFaction.get(faction)
  if (hit) return hit
  const out = scan(s, faction)
  byFaction.set(faction, out)
  return out
}

function scan(s: GameState, faction: FactionId): Outcome[] {
  const out: Outcome[] = []
  for (const e of s.log) {
    if (!('faction' in e) || e.faction !== faction) continue
    if (e.type === 'gym-cleared' && !e.auto) out.push({ turn: e.turn, cls: 'gym', won: true })
    // League runs count per battle: each member beaten is a win, the battle that ends the run a loss.
    else if (e.type === 'elite-four-member-defeated' || e.type === 'became-champion') out.push({ turn: e.turn, cls: 'league', won: true })
    else if (e.type === 'boss-defeated') out.push({ turn: e.turn, cls: 'boss', won: true })
    else if (e.type === 'invasion') out.push({ turn: e.turn, cls: 'war', won: e.won })
    else if (e.type === 'league-challenge-failed') {
      const cls = e.stage.startsWith('gym:') ? 'gym' : e.stage.startsWith('boss:') ? 'boss' : 'league'
      out.push({ turn: e.turn, cls, won: false })
    }
  }
  return out
}

export interface Streak { losses: number; lastLossTurn: number | null; longest: number }

export function streakOf(s: GameState, faction: FactionId, cls: BattleClass): Streak {
  let losses = 0
  let longest = 0
  let lastLossTurn: number | null = null
  for (const o of outcomes(s, faction).filter(o => o.cls === cls)) {
    if (o.won) losses = 0
    else {
      losses++
      lastLossTurn = o.turn
      longest = Math.max(longest, losses)
    }
  }
  return { losses, lastLossTurn, longest }
}

/** How many steps past the streak limit the class is (0 = not cautious; 1 at lossStreak losses, 2 at one more…). */
export function caution(s: GameState, faction: FactionId, cls: BattleClass, content: ContentPack): number {
  return Math.max(0, streakOf(s, faction, cls).losses - content.balance.ai.lossStreak + 1)
}

/** Win chance needed for this class now (A3 / A7b): + cautiousBonus per caution step, at most 0.95. */
export function thresholdFor(s: GameState, faction: FactionId, cls: BattleClass, content: ContentPack): number {
  const A = content.balance.ai
  return Math.min(0.95, A.thresholds[cls] + A.cautiousBonus * caution(s, faction, cls, content))
}

/** Months since the faction's last battle of any class (Infinity when never). */
export function idleMonths(s: GameState, faction: FactionId): number {
  const last = outcomes(s, faction).at(-1)
  return last ? s.turn - last.turn : Infinity
}

/** Reinforce now: a class is benched after a losing streak, or nothing was fought for stallMonths. */
export const reinforcing = (s: GameState, faction: FactionId, content: ContentPack) =>
  anyCooling(s, faction, content) || (s.turn >= content.balance.ai.stallMonths && idleMonths(s, faction) >= content.balance.ai.stallMonths)

/** True while this class is benched after a losing streak (A7b cooldown: cooldownMonths per caution step). */
export function coolingDown(s: GameState, faction: FactionId, cls: BattleClass, content: ContentPack): boolean {
  const step = caution(s, faction, cls, content)
  const last = streakOf(s, faction, cls).lastLossTurn
  return step > 0 && last !== null && s.turn - last < content.balance.ai.cooldownMonths * step
}

export const anyCooling = (s: GameState, faction: FactionId, content: ContentPack) =>
  (['gym', 'league', 'boss', 'war'] as const).some(c => coolingDown(s, faction, c, content))

/** Upgrades of `what` ("building:x" or "node:y") by the faction in the last investWindow months (A7c). */
export function recentInvestments(s: GameState, faction: FactionId, what: string, content: ContentPack): number {
  const since = s.turn - content.balance.ai.investWindow + 1
  let n = 0
  // The log is in turn order: walk back from the end until the window starts.
  for (let i = s.log.length - 1; i >= 0 && s.log[i]!.turn >= since; i--) {
    const e = s.log[i]!
    if ((e.type === 'building-upgraded' && e.faction === faction && `building:${e.building}` === what)
      || (e.type === 'node-upgraded' && e.faction === faction && `node:${e.nodeId}` === what)) n++
  }
  return n
}

/** A7c diminishing factor for another investment in `what`. */
export const diminishing = (s: GameState, faction: FactionId, what: string, content: ContentPack) =>
  content.balance.ai.investDiminish ** recentInvestments(s, faction, what, content)
