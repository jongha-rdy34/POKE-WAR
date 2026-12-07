/**
 * World map geometry (plan-phase7 M1): node positions from content (`x`, `y` on a 1000 × 600
 * canvas), with an automatic fallback layout; region outlines as padded convex hulls (a
 * self-drawn abstract map, no official artwork); edge kinds for line styles.
 */
import type { ContentPack } from '../../content/load.ts'
import type { NodeId } from '../../core/types.ts'

export const MAP_W = 1000
export const MAP_H = 600

export interface Point { x: number; y: number }

/** Map height for this content: 600, or more when a region lies lower (Sinnoh, phase 14). */
export function mapHeight(content: ContentPack): number {
  const ys = content.regions.flatMap(r => r.nodes.map(n => n.y ?? 0))
  return Math.max(MAP_H, Math.ceil((Math.max(0, ...ys) + 50) / 10) * 10)
}

/** Node id → position. Nodes without coordinates are placed on a circle inside their region's column. */
export function nodePositions(content: ContentPack): Map<NodeId, Point> {
  const out = new Map<NodeId, Point>()
  const cols = content.regions.length
  content.regions.forEach((r, ri) => {
    const cx = ((ri + 0.5) / cols) * MAP_W
    r.nodes.forEach((n, i) => {
      if (n.x !== undefined && n.y !== undefined) out.set(n.id, { x: n.x, y: n.y })
      else {
        const a = (i / r.nodes.length) * Math.PI * 2
        out.set(n.id, { x: cx + Math.cos(a) * (MAP_W / cols / 3), y: MAP_H / 2 + Math.sin(a) * (MAP_H / 3) })
      }
    })
  })
  return out
}

/** Convex hull (monotone chain), counter-clockwise. */
export function convexHull(points: readonly Point[]): Point[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (p.length <= 2) return p
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Point[] = []
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop()
    lower.push(q)
  }
  const upper: Point[] = []
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop()
    upper.push(q)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

export const pointsAttr = (pts: readonly Point[]) => pts.map(p => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')

export type RouteKind = 'land' | 'water' | 'sea-lane'

/** Every map edge with its drawing kind: land route, in-region water route, or sea lane between regions. */
export function mapEdges(content: ContentPack): { from: NodeId; to: NodeId; kind: RouteKind }[] {
  return [
    ...content.regions.flatMap(r => r.edges.map(e => ({ from: e.from, to: e.to, kind: (e.kind === 'land' ? 'land' : 'water') as RouteKind }))),
    ...content.connections.map(e => ({ from: e.from, to: e.to, kind: (e.kind === 'land' ? 'land' : 'sea-lane') as RouteKind })),
  ]
}

/** SVG path for an edge: straight, or a curve bowing away from the map centre for long sea lanes. */
export function edgePath(a: Point, b: Point, kind: RouteKind): string {
  if (kind !== 'sea-lane') return `M${a.x},${a.y} L${b.x},${b.y}`
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const bow = Math.min(160, len * 0.35)
  // Bow sideways to the lane, away from the centre of the map.
  let nx = -(b.y - a.y) / len
  let ny = (b.x - a.x) / len
  if (nx * (mx - MAP_W / 2) + ny * (my - MAP_H / 2) < 0) { nx = -nx; ny = -ny }
  return `M${a.x},${a.y} Q${Math.round(mx + nx * bow)},${Math.round(my + ny * bow)} ${b.x},${b.y}`
}
