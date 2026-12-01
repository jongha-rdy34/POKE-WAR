/** Target and move selection (SPEC-battle §5). Pure helpers over the engine's unit view. */
import type { BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'
import { distance } from './grid.ts'
import { effectiveness } from './type-chart.ts'
import type { Cell, Role } from './types.ts'

export interface TargetView {
  idx: number
  cell: Cell
  hp: number
  maxHp: number
  types: readonly PokemonType[]
}

export interface ChooserView {
  cell: Cell
  role: Role
  types: readonly PokemonType[]
  moves: readonly BattleMove[]
  stab: number
}

export function moveScore(user: ChooserView, move: BattleMove, target: TargetView): number {
  return move.power * (user.types.includes(move.type) ? user.stab : 1) * effectiveness(move.type, target.types)
}

const bestEffectiveness = (user: ChooserView, t: TargetView) =>
  Math.max(0, ...user.moves.map(m => effectiveness(m.type, t.types)))

/** Picks among `pool` by role (and type advantage first when the tactic asks for it). Ties → lower index. */
export function pickTarget(user: ChooserView, pool: readonly TargetView[], typeAdvantage: boolean): TargetView | null {
  if (pool.length === 0) return null
  let candidates = [...pool]
  if (typeAdvantage) {
    const top = Math.max(...candidates.map(t => bestEffectiveness(user, t)))
    candidates = candidates.filter(t => bestEffectiveness(user, t) === top)
  }
  const key = (t: TargetView): number => {
    switch (user.role) {
      case 'assault': return distance(user.cell, t.cell)
      case 'hold': return t.hp / t.maxHp
      case 'rear': return t.hp
    }
  }
  return candidates.reduce((best, t) => {
    const kb = key(best)
    const kt = key(t)
    return kt < kb || (kt === kb && t.idx < best.idx) ? t : best
  })
}

/** Nearest enemy (ties → lower index): the approach goal for movement. */
export function nearest(from: Cell, pool: readonly TargetView[]): TargetView | null {
  return pool.reduce<TargetView | null>((best, t) => {
    if (!best) return t
    const db = distance(from, best.cell)
    const dt = distance(from, t.cell)
    return dt < db || (dt === db && t.idx < best.idx) ? t : best
  }, null)
}

/** Best ready move that reaches `target`, by power × STAB × type. */
export function pickMove(user: ChooserView, ready: readonly BattleMove[], target: TargetView): BattleMove | null {
  const inRange = ready.filter(m => distance(user.cell, target.cell) <= m.range)
  return inRange.reduce<BattleMove | null>((best, m) => (!best || moveScore(user, m, target) > moveScore(user, best, target) ? m : best), null)
}
