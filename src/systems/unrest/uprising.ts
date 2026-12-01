/**
 * unrest ②: world tension uprisings (plan-phase5 U5–U8, T6).
 *  - Minor uprising (tension ≥ 40, none active): every faction loses one non-capital, unguarded
 *    node to a wild force (that node's encounter species, faction top-6 level × ratio).
 *  - Great uprising (tension ≥ 75, no great one active): an ownerless legend (content/legends.json,
 *    not yet in the registry) leads wild armies on `great.nodes` central nodes (ends of the links
 *    between regions, capitals excluded). Whoever beats the legend's force claims the legend.
 *  - Putting down the last uprising force lowers tension by `suppressRelief`.
 *  - Truce: while any uprising force stands, factions may not invade each other (rebels and
 *    uprisings may still be attacked by anyone).
 */
import type { ContentPack } from '../../content/load.ts'
import { createRng, weighted } from '../../core/rng.ts'
import type { FactionId, GameState, NodeId, Rebellion } from '../../core/types.ts'
import { topLevel } from '../conquest/invade.ts'
import { addPokemon } from '../roster/pokemon.ts'

const isUprising = (r: Rebellion) => r.kind === 'uprising' || r.kind === 'great-uprising'
export const uprisingActive = (state: GameState): boolean => state.rebellions.some(isUprising)

function hash(state: GameState, ...parts: string[]): number {
  let h = (state.seed ^ Math.imul(state.turn + 11, 0x85ebca6b)) >>> 0
  for (const p of parts) for (let i = 0; i < p.length; i++) h = Math.imul(h ^ p.charCodeAt(i), 16777619) >>> 0
  return h
}

function wildUnits(state: GameState, node: NodeId, size: number, level: number, content: ContentPack): Rebellion['units'] {
  const table = content.encounters[node] ?? []
  let rng = createRng(hash(state, 'wild', node))
  const out: Rebellion['units'] = []
  for (let i = 0; i < size && table.length; i++) {
    const d = weighted(rng, table.map(e => ({ item: e.species, weight: e.weight })))
    rng = d.rng
    out.push({ species: d.value, level })
  }
  return out
}

const clampLevel = (x: number) => Math.max(1, Math.min(100, Math.round(x)))

/** Nodes on the links between regions (map centre), excluding capitals and nodes already held by a force. */
export function centralNodes(state: GameState, content: ContentPack): NodeId[] {
  const ends = new Set(content.connections.flatMap(e => [e.from, e.to]))
  const capitals = new Set(Object.values(content.capitals))
  return [...ends].filter(n => !capitals.has(n) && !state.rebellions.some(r => r.nodeId === n)).sort()
}

function seize(state: GameState, node: NodeId, kind: Rebellion['kind'], units: Rebellion['units'], legend: string | null): GameState {
  const against = state.nodes.find(n => n.id === node)?.owner ?? null
  const r: Rebellion = { id: `up-${state.turn}-${node}`, kind, group: 'wild', nodeId: node, against, units, legend }
  return { ...state, nodes: state.nodes.map(n => (n.id === node ? { ...n, owner: null } : n)), rebellions: [...state.rebellions, r] }
}

function startMinor(state: GameState, content: ContentPack): GameState {
  const M = content.balance.uprising.minor
  let s = state
  const nodes: NodeId[] = []
  for (const f of state.factions) {
    if (f.defeated) continue
    const guarded = new Set(f.squads.filter(q => !q.voyage).map(q => q.nodeId))
    const options = s.nodes.filter(n => n.owner === f.id && content.capitals[n.regionId] !== n.id && !guarded.has(n.id) && !s.rebellions.some(r => r.nodeId === n.id) && (content.encounters[n.id]?.length ?? 0) > 0)
      .map(n => n.id).sort((a, b) => hash(s, f.id, a) - hash(s, f.id, b) || (a < b ? -1 : 1))
    const node = options[0]
    if (!node) continue
    s = seize(s, node, 'uprising', wildUnits(s, node, M.size, topLevel(s, f.id) * M.levelRatio, content), null)
    nodes.push(node)
  }
  return nodes.length ? { ...s, log: [...s.log, { turn: s.turn, type: 'uprising-started', kind: 'minor', nodes, legend: null, tension: s.tension.value }] } : s
}

function startGreat(state: GameState, content: ContentPack): GameState {
  const G = content.balance.uprising.great
  const free = content.legends.uprisingCandidates.filter(sp => state.legends[sp] === undefined && !state.factions.some(f => f.pokemon.some(p => p.species === sp)))
  const sites = centralNodes(state, content).sort((a, b) => hash(state, 'site', a) - hash(state, 'site', b) || (a < b ? -1 : 1)).slice(0, G.nodes)
  if (free.length === 0 || sites.length === 0) return state
  const legend = free[hash(state, 'legend') % free.length]!
  const strongest = Math.max(...state.factions.filter(f => !f.defeated).map(f => topLevel(state, f.id)))
  const level = clampLevel(strongest * G.levelRatio)
  let s = state
  sites.forEach((node, i) => {
    const wild = wildUnits(s, node, i === 0 ? G.size - 1 : G.size, level, content)
    const units = i === 0 ? [{ species: legend, level: clampLevel(level + G.legendLevelBonus) }, ...wild] : wild
    s = seize(s, node, 'great-uprising', units, i === 0 ? legend : null)
  })
  return { ...s, log: [...s.log, { turn: s.turn, type: 'uprising-started', kind: 'great', nodes: sites, legend, tension: s.tension.value }] }
}

/** Month end (stability-tension phase): start uprisings when tension crosses the thresholds. */
export function checkUprisings(state: GameState, content: ContentPack): GameState {
  const U = content.balance.uprising
  const t = state.tension.value
  if (t >= U.greatThreshold && !state.rebellions.some(r => r.kind === 'great-uprising')) return startGreat(state, content)
  if (t >= U.minorThreshold && !uprisingActive(state)) return startMinor(state, content)
  return state
}

/**
 * After a won battle at an uprising node (called when the force is removed): a legend leader
 * joins the winner (registry), and if no uprising force remains tension drops.
 */
export function afterUprisingSuppressed(state: GameState, faction: FactionId, r: Rebellion, content: ContentPack): GameState {
  let s = state
  if (r.legend && s.legends[r.legend] === undefined) {
    const level = r.units.find(u => u.species === r.legend)?.level ?? 50
    const added = addPokemon(s, faction, r.legend, level, content)
    s = added.state
    if (added.added) s = { ...s, legends: { ...s.legends, [r.legend]: faction }, log: [...s.log, { turn: s.turn, type: 'legend-claimed', faction, species: r.legend, via: 'great-uprising' }] }
  }
  if (!uprisingActive(s)) {
    const value = Math.max(0, Math.round((s.tension.value - content.balance.uprising.suppressRelief) * 10) / 10)
    s = { ...s, tension: { ...s.tension, value }, log: [...s.log, { turn: s.turn, type: 'uprising-ended', faction, tension: value }] }
  }
  return s
}
