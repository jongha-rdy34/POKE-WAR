/**
 * Move shapes (phase 12 L3, design 10 B-4 P1/P9): which grid cells a legend move covers.
 * Pure geometry; the engine decides who stands there. "Forward" is +x for the attacker and −x
 * for the defender (P9). Every shape is clipped to the grid.
 */
import type { MoveShape } from '../../content/schema.ts'
import { forward, type GridSpec } from './grid.ts'
import type { Cell, Side } from './types.ts'

const inGrid = (g: Pick<GridSpec, 'width' | 'height'>, c: Cell) => c.x >= 0 && c.y >= 0 && c.x < g.width && c.y < g.height

/** n×n square: odd sizes centred on `at`; even sizes from `at` towards `dir` (x) and down (y). */
export function square(at: Cell, size: number, dir: 1 | -1, g: Pick<GridSpec, 'width' | 'height'>): Cell[] {
  const out: Cell[] = []
  if (size % 2 === 1) {
    const k = (size - 1) / 2
    for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) out.push({ x: at.x + dx, y: at.y + dy })
  } else {
    for (let dy = 0; dy < size; dy++) for (let i = 0; i < size; i++) out.push({ x: at.x + dir * i, y: at.y + dy })
  }
  return out.filter(c => inGrid(g, c))
}

/** `length` columns in front of `at` × `width` rows centred on its row (an even width adds the extra row below). */
export function frontRect(at: Cell, length: number, width: number, dir: 1 | -1, g: Pick<GridSpec, 'width' | 'height'>): Cell[] {
  const top = at.y - Math.floor((width - 1) / 2)
  const out: Cell[] = []
  for (let i = 1; i <= length; i++) for (let r = 0; r < width; r++) out.push({ x: at.x + dir * i, y: top + r })
  return out.filter(c => inGrid(g, c))
}

/** Cells on the straight line from `from` through `to`, continued to the grid edge (excluding `from`). */
export function ray(from: Cell, to: Cell, g: Pick<GridSpec, 'width' | 'height'>): Cell[] {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const steps = Math.max(Math.abs(dx), Math.abs(dy))
  if (steps === 0) return []
  const out: Cell[] = []
  const seen = new Set<string>()
  for (let i = 1; ; i++) {
    const c = { x: from.x + Math.round((dx * i) / steps), y: from.y + Math.round((dy * i) / steps) }
    if (!inGrid(g, c)) break
    const k = `${c.x},${c.y}`
    if (!seen.has(k)) { seen.add(k); out.push(c) }
  }
  return out
}

/**
 * Cells a shape covers. `target` is the chosen enemy's cell for target-based shapes (null for
 * self-centred and front shapes). Unit-based shapes (multi-target, all-enemies, random-cell) are
 * resolved by the engine and return [] here.
 */
export function shapeCells(shape: MoveShape, user: Cell, side: Side, target: Cell | null, g: Pick<GridSpec, 'width' | 'height'>): Cell[] {
  const dir = forward(side)
  switch (shape.kind) {
    case 'single': return target ? [target] : []
    case 'self-square': return square(user, shape.size, dir, g)
    case 'front-rect': return frontRect(user, shape.length, shape.width, dir, g)
    case 'target-square': return target ? square(target, shape.size, dir, g) : []
    case 'self-columns': {
      const k = Math.floor((shape.width - 1) / 2)
      const out: Cell[] = []
      for (let x = user.x - k; x <= user.x + k; x++) for (let y = 0; y < g.height; y++) out.push({ x, y })
      return out.filter(c => inGrid(g, c))
    }
    case 'target-rect': return target ? frontRect({ x: target.x - dir, y: target.y }, shape.length, shape.width, dir, g) : []
    case 'line': return target ? ray(user, target, g) : []
    default: return []
  }
}
