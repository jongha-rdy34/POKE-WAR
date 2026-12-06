/**
 * unrest ②: world tension uprisings (plan-phase5 U5–U8, T6).
 *  - Minor uprising (tension ≥ 40, none active): every faction loses one non-capital, unguarded
 *    node to a wild force (that node's encounter species, faction top-6 level × ratio).
 *  - Great uprising (tension ≥ 75, no great one active): an ownerless legend (content/legends.json,
 *    not yet in the registry) leads wild armies on `great.nodes` central nodes (ends of the links
 *    between regions, capitals excluded). Whoever beats the legend's force claims the legend.
 *  - Putting down the last uprising force lowers tension by `suppressRelief`; then no new uprising
 *    starts for `cooldownMonths` (playtest-6 D7: waves no longer follow each other at once).
 *  - Truce (SPEC-delta-playtest2 U): for `truceMonths` after an uprising force appears, the
 *    factions whose home regions touch its region (that region and those linked to it) may not
 *    invade each other; other fronts go on. Rebels and uprisings may always be attacked.
 *  - Forces only appear where some faction's squads can reach (a neighbour held by a faction that
 *    has squads), so a truce never waits on a force nobody can attack.
 */
import type { ContentPack } from '../../content/load.ts'
import { createRng, weighted } from '../../core/rng.ts'
import type { FactionId, GameState, NodeId, Rebellion } from '../../core/types.ts'
import { topLevel } from '../conquest/invade.ts'
import { seaNeighbours } from '../conquest/squads.ts'
import { adjacentNodes } from '../league/army.ts'
import { addPokemon } from '../roster/pokemon.ts'

const isUprising = (r: Rebellion) => r.kind === 'uprising' || r.kind === 'great-uprising'
export const uprisingActive = (state: GameState): boolean => state.rebellions.some(isUprising)

/** A region and the regions linked to it by a cross-region connection. */
export function touchingRegions(region: string, content: ContentPack): Set<string> {
  const out = new Set([region])
  for (const e of content.connections) {
    const a = content.nodeIndex[e.from]?.regionId
    const b = content.nodeIndex[e.to]?.regionId
    if (a === region && b) out.add(b)
    if (b === region && a) out.add(a)
  }
  return out
}

/** Uprising forces still imposing a truce (appeared less than `truceMonths` ago). */
export const truceForces = (state: GameState, content: ContentPack): Rebellion[] =>
  state.rebellions.filter(r => isUprising(r) && state.turn - r.since < content.balance.uprising.truceMonths)

/** True when an uprising truce forbids factions `a` and `b` invading each other (playtest-2 U). */
export function truceBetween(state: GameState, a: FactionId, b: FactionId, content: ContentPack): boolean {
  return truceForces(state, content).some(r => {
    const near = touchingRegions(content.nodeIndex[r.nodeId]?.regionId ?? '', content)
    return near.has(a) && near.has(b)
  })
}

const near = (n: NodeId, content: ContentPack) => [...adjacentNodes(n, content), ...seaNeighbours(n, content)]

/**
 * Some squad can actually attack `node` (Codex #5-2): from where it stands it walks through its
 * faction's own nodes free of forces (never through `node` or the `seized` nodes taken at the same
 * time) to a node next to `node` by land, water or sea route.
 */
export function reachable(state: GameState, node: NodeId, content: ContentPack, seized: ReadonlySet<NodeId> = new Set()): boolean {
  const blocked = (n: NodeId) => n === node || seized.has(n) || state.rebellions.some(r => r.nodeId === n)
  const owner = (n: NodeId) => state.nodes.find(x => x.id === n)?.owner ?? null
  for (const f of state.factions) {
    if (f.defeated) continue
    const seen = new Set<NodeId>()
    const queue = f.squads.filter(q => !q.voyage && !blocked(q.nodeId)).map(q => q.nodeId)
    for (const n of queue) seen.add(n)
    while (queue.length) {
      const cur = queue.shift()!
      if (near(cur, content).includes(node)) return true
      for (const n of near(cur, content)) {
        if (seen.has(n) || blocked(n) || owner(n) !== f.id) continue
        seen.add(n)
        queue.push(n)
      }
    }
  }
  return false
}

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
  const r: Rebellion = { id: `up-${state.turn}-${node}`, kind, group: 'wild', nodeId: node, against, units, legend, since: state.turn }
  return { ...state, nodes: state.nodes.map(n => (n.id === node ? { ...n, owner: null } : n)), rebellions: [...state.rebellions, r] }
}

function startMinor(state: GameState, content: ContentPack): GameState {
  const M = content.balance.uprising.minor
  let s = state
  const nodes: NodeId[] = []
  for (const f of state.factions) {
    if (f.defeated) continue
    const guarded = new Set(f.squads.filter(q => !q.voyage).map(q => q.nodeId))
    const options = s.nodes.filter(n => n.owner === f.id && content.capitals[n.regionId] !== n.id && !guarded.has(n.id) && !s.rebellions.some(r => r.nodeId === n.id) && (content.encounters[n.id]?.length ?? 0) > 0 && reachable(s, n.id, content))
      .map(n => n.id).sort((a, b) => hash(s, f.id, a) - hash(s, f.id, b) || (a < b ? -1 : 1))
    const node = options[0]
    if (!node) continue
    s = seize(s, node, 'uprising', wildUnits(s, node, M.size, clampLevel(topLevel(s, f.id) * M.levelRatio), content), null)
    nodes.push(node)
  }
  return nodes.length ? { ...s, log: [...s.log, { turn: s.turn, type: 'uprising-started', kind: 'minor', nodes, legend: null, tension: s.tension.value }] } : s
}

function startGreat(state: GameState, content: ContentPack): GameState {
  const G = content.balance.uprising.great
  const free = content.legends.uprisingCandidates.filter(sp => state.legends[sp] === undefined && !state.factions.some(f => f.pokemon.some(p => p.species === sp)))
  // Sites in hash order; a candidate joins only if every site, earlier ones too, stays reachable
  // with the whole set seized at once (Codex #6-2: a later site must not cut an earlier one off).
  const sites: NodeId[] = []
  for (const n of centralNodes(state, content).sort((a, b) => hash(state, 'site', a) - hash(state, 'site', b) || (a < b ? -1 : 1))) {
    if (sites.length >= G.nodes) break
    const next = [...sites, n]
    if (next.every(x => reachable(state, x, content, new Set(next.filter(y => y !== x))))) sites.push(n)
  }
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

/** playtest-6 D7: true for `cooldownMonths` after the last uprising force was put down. */
export function coolingDown(state: GameState, content: ContentPack): boolean {
  for (let i = state.log.length - 1; i >= 0; i--) {
    const e = state.log[i]!
    if (e.type === 'uprising-ended') return state.turn - e.turn < content.balance.uprising.cooldownMonths
    if (e.type === 'uprising-started') return false
  }
  return false
}

/** Month end (stability-tension phase): start uprisings when tension crosses the thresholds. */
export function checkUprisings(state: GameState, content: ContentPack): GameState {
  const U = content.balance.uprising
  if (coolingDown(state, content)) return state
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
