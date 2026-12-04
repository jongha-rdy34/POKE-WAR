/** A region on its own (new-game region cards, plan-phase7 M7): self-drawn outline, routes, nodes. */
import type { ContentPack } from '../../content/load.ts'
import { convexHull, edgePath, mapEdges, nodePositions, pointsAttr } from './geometry.ts'
import { FACTION_COLOR } from './colors.ts'
import { regionMapImage } from '../assets.ts'

export function RegionMini({ content, region }: { content: ContentPack; region: string }) {
  const r = content.regions.find(x => x.id === region)!
  const pos = nodePositions(content)
  const pts = r.nodes.map(n => pos.get(n.id)!)
  const pad = 60
  const minX = Math.min(...pts.map(p => p.x)) - pad
  const minY = Math.min(...pts.map(p => p.y)) - pad
  const w = Math.max(...pts.map(p => p.x)) + pad - minX
  const h = Math.max(...pts.map(p => p.y)) + pad - minY
  const ids = new Set(r.nodes.map(n => n.id))
  const edges = mapEdges(content).filter(e => ids.has(e.from) && ids.has(e.to))
  const color = FACTION_COLOR[region] ?? '#888'
  return (
    <svg className="region-mini" viewBox={`${minX} ${minY} ${w} ${h}`} aria-hidden="true">
      <rect x={minX} y={minY} width={w} height={h} fill="var(--map-sea)" />
      <polygon points={pointsAttr(convexHull(pts))} fill="var(--map-land)" stroke="var(--map-land)" strokeWidth="70" strokeLinejoin="round" />
      {/* playtest-4 U6: the original region map, faint, under the routes (bundled; none → the drawn land only). */}
      {regionMapImage(region) && <image href={regionMapImage(region)!} x={minX} y={minY} width={w} height={h} preserveAspectRatio="xMidYMid slice" opacity="0.45" />}
      {edges.map(e => <path key={`${e.from}-${e.to}`} d={edgePath(pos.get(e.from)!, pos.get(e.to)!, e.kind)} className={`route route-${e.kind}`} />)}
      {r.nodes.map(n => {
        const p = pos.get(n.id)!
        return n.capital
          ? <text key={n.id} x={p.x} y={p.y + 9} textAnchor="middle" fontSize="28" fill={color} stroke="#1d2330" strokeWidth="1">★</text>
          : <circle key={n.id} cx={p.x} cy={p.y} r="10" fill={color} stroke="#1d2330" strokeWidth="2" />
      })}
    </svg>
  )
}
