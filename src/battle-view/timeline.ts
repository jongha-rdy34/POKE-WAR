/**
 * Display timeline (phase 12 L2, design 10 B-2): the battle clock plus hold sections where the
 * battle stops for a cut-in. Pure and unit tested; the view only feeds it frame times.
 *  - A hold sits at the tick of a `use-move` whose move shows a cut-in (content/presentation.json)
 *    and whose user is a super legend. The first use of a move runs full length (1.0 s at 1×);
 *    later uses run short (0.4 s) unless that setting is off. Reduced motion: always 0.4 s.
 *  - Seconds are 1× seconds: at 2× a hold takes half as long, like the battle itself.
 *  - At 4× there are no holds (the view shows a toast when the battle passes one).
 */
import type { BattleLog } from '../systems/battle/types.ts'
import presentationJson from '../../content/presentation.json'

export type Tier = 'legend' | 'box'
export interface Presentation {
  tiers: Record<string, Tier>
  moves: Record<string, { cutIn?: boolean; image?: string }>
}
export const PRESENTATION = presentationJson as unknown as Presentation

export const FULL_SECONDS = 1.0
export const SHORT_SECONDS = 0.4

export interface Hold {
  tick: number
  unit: number
  move: string
  /** Length at 1×. */
  seconds: number
  full: boolean
}

export function buildHolds(log: BattleLog, pres: Presentation, opts: { shortRepeats: boolean; reduced: boolean }): Hold[] {
  const seen = new Set<string>()
  const holds: Hold[] = []
  for (const e of log.events) {
    if (e.type !== 'use-move' || !pres.moves[e.move]?.cutIn) continue
    if (pres.tiers[log.units[e.unit]!.species] !== 'box') continue
    const full = !seen.has(e.move) || !opts.shortRepeats
    seen.add(e.move)
    holds.push({ tick: e.tick, unit: e.unit, move: e.move, full, seconds: opts.reduced || !full ? SHORT_SECONDS : FULL_SECONDS })
  }
  return holds
}

export interface Clock {
  /** Battle tick (fractional). */
  tick: number
  /** Index of the next hold not yet finished (or skipped). */
  hold: number
  /** 1× seconds left in the hold at `hold`; 0 when not inside a hold. */
  holdLeft: number
}

export const START: Clock = { tick: 0, hold: 0, holdLeft: 0 }

/** Advance by `dt` real seconds at `speed` (1, 2 or 4). Holds are skipped at 4× and beyond. */
export function advance(c: Clock, dt: number, speed: number, holds: readonly Hold[], ticksPerSecond: number): Clock {
  let { tick, hold, holdLeft } = c
  let rem = dt * speed
  while (rem > 1e-9) {
    // Codex #9-4: switching to 4× during a cut-in ends it now (the view shows it as a toast).
    if (holdLeft > 0 && speed >= 4) { holdLeft = 0; hold++; continue }
    if (holdLeft > 0) {
      const used = Math.min(rem, holdLeft)
      holdLeft -= used
      rem -= used
      if (holdLeft <= 1e-9) { holdLeft = 0; hold++ }
      continue
    }
    const next = holds[hold]
    const toGo = rem * ticksPerSecond
    if (next && tick + toGo >= next.tick) {
      rem -= Math.max(0, next.tick - tick) / ticksPerSecond
      tick = Math.max(tick, next.tick)
      if (speed >= 4) hold++
      else holdLeft = next.seconds
      continue
    }
    tick += toGo
    rem = 0
  }
  return { tick, hold, holdLeft }
}

/** The hold being shown, if any. */
export const currentHold = (c: Clock, holds: readonly Hold[]): Hold | null => (c.holdLeft > 0 ? holds[c.hold] ?? null : null)
