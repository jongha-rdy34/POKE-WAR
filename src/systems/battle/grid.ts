/** Grid geometry for battles: Chebyshev distance, deploy zones and the step rule (SPEC-battle §1, §4). */
import type { Cell, Side } from './types.ts'

export interface GridSpec {
  width: number
  height: number
  deployColumns: number
}

export const distance = (a: Cell, b: Cell): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
export const sameCell = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y
export const forward = (side: Side): 1 | -1 => (side === 'attacker' ? 1 : -1)

export function inDeployZone(cell: Cell, side: Side, g: GridSpec): boolean {
  if (cell.y < 0 || cell.y >= g.height) return false
  return side === 'attacker' ? cell.x >= 0 && cell.x < g.deployColumns : cell.x >= g.width - g.deployColumns && cell.x < g.width
}

export function backEdge(side: Side, g: GridSpec): number {
  return side === 'attacker' ? 0 : g.width - 1
}

/** Neighbour order relative to the side's forward direction: forward, forward-diagonals, sideways, back-diagonals, back. */
export function neighbours(cell: Cell, side: Side): Cell[] {
  const f = forward(side)
  return [
    [f, 0], [f, -1], [f, 1], [0, -1], [0, 1], [-f, -1], [-f, 1], [-f, 0],
  ].map(([dx, dy]) => ({ x: cell.x + dx!, y: cell.y + dy! }))
}

export interface StepInput {
  from: Cell
  side: Side
  /** Cell to approach (or flee from when `away`). */
  goal: Cell
  prev: Cell | null
  isFree: (c: Cell) => boolean
  /** Extra constraint (e.g. hold units' advance limit). */
  allowed?: (c: Cell) => boolean
  away?: boolean
}

/**
 * Greedy one-tile step. Prefers a free cell that improves the distance; if none (R2),
 * a free cell at equal distance other than the previous cell; otherwise stays (null).
 */
export function chooseStep(i: StepInput): Cell | null {
  const here = distance(i.from, i.goal)
  const options = neighbours(i.from, i.side).filter(c => i.isFree(c) && (i.allowed?.(c) ?? true))
  const better = (d: number) => (i.away ? d > here : d < here)
  let best: Cell | null = null
  let bestD = 0
  for (const c of options) {
    const d = distance(c, i.goal)
    if (!better(d)) continue
    if (best === null || (i.away ? d > bestD : d < bestD)) {
      best = c
      bestD = d
    }
  }
  if (best) return best
  return options.find(c => distance(c, i.goal) === here && !(i.prev && sameCell(c, i.prev))) ?? null
}
