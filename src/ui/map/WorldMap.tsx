/**
 * The main screen's world map (plan-phase7 M1–M3, U3/U5/U6): a self-drawn SVG of the three regions,
 * routes by kind, nodes in their owner's colour with icons (capital, port, gym, closed, forces),
 * squads on their nodes. Selecting a squad highlights where it can move (green) and attack (red).
 * Every node is a keyboard button (Tab / Enter / Space, M8).
 */
import { useMemo, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { FactionId, GameState, NodeId } from '../../core/types.ts'
import { openNodes } from '../../systems/roster/capture.ts'
import { edgePath, convexHull, mapHeight, MAP_W, mapEdges, nodePositions, pointsAttr } from './geometry.ts'
import { FACTION_COLOR, factionLabel } from './colors.ts'
import { regionMapImage } from '../assets.ts'

export interface MapHighlights {
  move: ReadonlySet<NodeId>
  attack: ReadonlySet<NodeId>
}

interface Props {
  content: ContentPack
  game: GameState
  player: FactionId | null
  selected: NodeId | null
  highlights?: MapHighlights
  onSelect: (node: NodeId) => void
}

const FORCE_LABEL: Record<string, string> = { rebels: '반란군', uprising: '소봉기', 'great-uprising': '대봉기', hideout: '아지트' }

export function WorldMap({ content, game, player, selected, highlights, onSelect }: Props) {
  const pos = useMemo(() => nodePositions(content), [content])
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const edges = useMemo(() => mapEdges(content), [content])
  const mapH = mapHeight(content)
  const hulls = useMemo(() => content.regions.map(r => ({ id: r.id, name: r.name, hull: convexHull(r.nodes.map(n => pos.get(n.id)!)) })), [content, pos])
  const gymAt = useMemo(() => new Map(Object.values(content.leagues).flatMap(l => l.gyms.map(g => [g.nodeId, g] as const))), [content])
  const me = player ? game.factions.find(f => f.id === player) : undefined
  const open = useMemo(() => (player ? openNodes(game, player, content) : new Set<string>()), [game, player, content])
  const ownerOf = (id: NodeId) => game.nodes.find(n => n.id === id)?.owner ?? null
  /** Species of the squad's highest-level pokemon. */
  const leadOf = (faction: FactionId, ids: readonly string[]) => {
    const mons = game.factions.find(f => f.id === faction)?.pokemon.filter(p => ids.includes(p.id)) ?? []
    return mons.reduce<(typeof mons)[number] | null>((a, p) => (!a || p.level > a.level ? p : a), null)?.species ?? null
  }

  return (
    <svg className="world-map" viewBox={`0 0 ${MAP_W} ${mapH}`} role="group" aria-label="세계 지도: 거점을 선택하면 정보와 행동이 나옵니다">
      <defs>
        <pattern id="sea" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 12 q6 -6 12 0 t12 0" fill="none" stroke="var(--map-wave)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={MAP_W} height={mapH} fill="var(--map-sea)" />
      <rect width={MAP_W} height={mapH} fill="url(#sea)" opacity="0.6" />
      {hulls.map(h => (
        <g key={h.id} className={`region-shape region-${h.id}`}>
          <polygon points={pointsAttr(h.hull)} fill="var(--map-land)" stroke="var(--map-land)" strokeWidth="90" strokeLinejoin="round" />
          <polygon points={pointsAttr(h.hull)} fill="none" stroke={FACTION_COLOR[h.id] ?? '#888'} strokeOpacity="0.35" strokeWidth="94" strokeLinejoin="round" className="region-rim" />
          <polygon points={pointsAttr(h.hull)} fill="var(--map-land)" stroke="var(--map-land)" strokeWidth="86" strokeLinejoin="round" />
          {/* playtest-2 B3: the original region map as a translucent background inside the region (hotlink; a failed load leaves the SVG). */}
          {regionMapImage(h.id) && !failed.has(h.id) && (() => {
            const xs = h.hull.map(p => p.x)
            const ys = h.hull.map(p => p.y)
            const x = Math.min(...xs) - 40
            const y = Math.min(...ys) - 40
            return (
              <>
                <clipPath id={`clip-${h.id}`}><polygon points={pointsAttr(h.hull)} stroke="#000" strokeWidth="80" strokeLinejoin="round" /></clipPath>
                <image className="region-bg" href={regionMapImage(h.id)!} x={x} y={y} width={Math.max(...xs) + 40 - x} height={Math.max(...ys) + 40 - y}
                  preserveAspectRatio="xMidYMid slice" clipPath={`url(#clip-${h.id})`} opacity="0.35" onError={() => setFailed(f => new Set(f).add(h.id))} />
              </>
            )
          })()}
          <text className="region-label" textAnchor="middle" x={h.hull.reduce((a, p) => a + p.x, 0) / h.hull.length} y={Math.max(26, Math.min(...h.hull.map(p => p.y)) - 52)}>{h.name}</text>
        </g>
      ))}
      {edges.map(e => {
        const a = pos.get(e.from)!
        const b = pos.get(e.to)!
        return <path key={`${e.from}-${e.to}`} d={edgePath(a, b, e.kind)} className={`route route-${e.kind}`} />
      })}
      {content.regions.flatMap(r => r.nodes).map(n => {
        const p = pos.get(n.id)!
        const owner = ownerOf(n.id)
        const gym = gymAt.get(n.id)
        const force = game.rebellions.find(x => x.nodeId === n.id)
        const squads = game.factions.flatMap(f => f.squads.filter(q => q.nodeId === n.id && !q.voyage).map(q => ({ f: f.id, q })))
        const mine = squads.filter(s => s.f === player)
        const closed = !!player && owner === player && !open.has(n.id)
        const beaten = !!gym && !!me?.league.gymsBeaten.includes(gym.id)
        const move = highlights?.move.has(n.id)
        const attack = highlights?.attack.has(n.id)
        const label = [
          n.name, factionLabel(owner, content), n.capital ? '수도' : '', n.port ? '항구' : '', gym ? `체육관${beaten ? '(배지)' : ''}` : '',
          closed ? '닫힌 거점' : '', force ? FORCE_LABEL[force.kind] ?? '' : '', mine.length ? `내 부대 ${mine.length}` : '',
          squads.length > mine.length ? `다른 부대 ${squads.length - mine.length}` : '', move ? '이동 가능' : '', attack ? '침공 가능' : '',
        ].filter(Boolean).join(', ')
        const activate = () => onSelect(n.id)
        return (
          <g key={n.id} className={`node${selected === n.id ? ' selected' : ''}${move ? ' can-move' : ''}${attack ? ' can-attack' : ''}`} transform={`translate(${p.x},${p.y})`}
            role="button" tabIndex={0} aria-label={label} aria-pressed={selected === n.id}
            onClick={activate} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate() } }}>
            {(move || attack) && <circle r="24" className="node-halo" />}
            {n.capital && <circle r="20" className="node-capital-ring" stroke={FACTION_COLOR[owner ?? ''] ?? '#777'} />}
            <circle r="15" className="node-dot" fill={owner ? FACTION_COLOR[owner] : 'var(--map-neutral)'} />
            <text className="node-glyph" dy="5">{n.capital ? '★' : n.kind === 'island' ? '◆' : n.kind === 'town' ? '•' : '■'}</text>
            {gym && <g className={`badge gym${beaten ? ' beaten' : ''}`} transform="translate(13,-13)"><circle r="7" /><text dy="3.5">G</text></g>}
            {n.port && <text className="badge port" x="-24" y="-8">⚓</text>}
            {closed && <text className="badge lock" x="-22" y="16">🔒</text>}
            {force && <text className={`badge force force-${force.kind}`} x="14" y="20">{force.kind === 'hideout' ? '⚑' : '🔥'}</text>}
            {/* playtest-2 B1: each squad as its highest-level pokemon, big, ringed in its faction's colour. */}
            {squads.slice(0, 3).map((s, i) => {
              const lead = leadOf(s.f, s.q.pokemonIds)
              const x = (i - (Math.min(3, squads.length) - 1) / 2) * 30
              return (
                <g key={s.q.id} className={`squad-token${s.f === player ? ' mine' : ''}`} transform={`translate(${x},34)`}>
                  <circle r="17" fill="#fff" stroke={FACTION_COLOR[s.f]} strokeWidth={s.f === player ? 4 : 3} />
                  {lead && <image href={content.species[lead]?.sprites.front} x="-29" y="-31" width="58" height="58" style={{ imageRendering: 'pixelated' }} />}
                </g>
              )
            })}
            {squads.length > 3 && <text className="badge" x="50" y="40">+{squads.length - 3}</text>}
            <text className="node-name" y="-22">{n.name}</text>
          </g>
        )
      })}
    </svg>
  )
}
