/**
 * unrest ①: rebels (plan-phase5 U3, U4). Content-driven groups (content/rebels.json).
 *  - Stability < rebelThreshold (30): if no rebels already stand against that faction in that
 *    region, the region's evil group seizes one of the faction's non-capital nodes there
 *    (no squad stationed). Units: group species at the faction's top-6 level × levelRatio.
 *  - Stability < defectThreshold (10): one more non-capital node defects every month.
 *  - A node held by rebels has no owner (no production, no encounters); anyone eligible may
 *    take it by invasion; the faction it rose against may always do so and gains suppressBonus.
 * Group choice: the region's faction trainer filters (Giovanni → Kanto resistance; Maxie → Aqua
 * only; Archie → Magma only); several candidates → seeded pick.
 */
import type { ContentPack } from '../../content/load.ts'
import type { RebelGroup } from '../../content/schema.ts'
import { createRng, int, weighted } from '../../core/rng.ts'
import type { Faction, FactionId, GameState, NodeId, Rebellion, RegionId } from '../../core/types.ts'
import { topLevel } from '../conquest/invade.ts'
import { addStability } from './stability.ts'
import { hideoutRemoved } from '../trainers/quests.ts'
import { afterUprisingSuppressed } from './uprising.ts'

function hashSeed(state: GameState, ...parts: string[]): number {
  let h = (state.seed ^ Math.imul(state.turn + 7, 0x9e3779b1)) >>> 0
  for (const p of parts) for (let i = 0; i < p.length; i++) h = Math.imul(h ^ p.charCodeAt(i), 16777619) >>> 0
  return h
}

/** Rebel groups that may rise in `region` given who leads that region's own faction. */
export function rebelGroupsFor(state: GameState, region: RegionId, content: ContentPack): RebelGroup[] {
  const leader = state.factions.find(f => f.id === region)?.trainerId
  return content.rebels.filter(g => g.region === region
    && (!g.onlyTrainers || (leader !== undefined && g.onlyTrainers.includes(leader)))
    && !(leader !== undefined && g.excludeTrainers?.includes(leader)))
}

export const rebellionAt = (state: GameState, node: NodeId): Rebellion | undefined => state.rebellions.find(r => r.nodeId === node)

/** Units of a new rebel force (deterministic per turn and node). */
export function rebelUnits(state: GameState, group: RebelGroup, against: FactionId, node: NodeId, content: ContentPack): Rebellion['units'] {
  const R = content.balance.unrest.rebels
  const level = Math.max(1, Math.min(100, Math.round(topLevel(state, against) * R.levelRatio)))
  let rng = createRng(hashSeed(state, 'units', node))
  const units: Rebellion['units'] = []
  for (let i = 0; i < R.size; i++) {
    const d = weighted(rng, group.species.map(s => ({ item: s, weight: 1 })))
    rng = d.rng
    units.push({ species: d.value, level })
  }
  return units
}

/** Seizes `node` for a rebel group (the node loses its owner). */
export function raiseRebellion(state: GameState, f: Faction, region: RegionId, node: NodeId, defected: boolean, content: ContentPack): GameState {
  const groups = rebelGroupsFor(state, region, content)
  if (groups.length === 0) return state
  const pick = groups.length === 1 ? groups[0]! : groups[int(createRng(hashSeed(state, 'group', region)), 0, groups.length - 1).value]!
  const rebellion: Rebellion = {
    id: `rb-${state.turn}-${node}`, kind: 'rebels', group: pick.id, nodeId: node, against: f.id,
    units: rebelUnits(state, pick, f.id, node, content), legend: null, since: state.turn,
  }
  return {
    ...state,
    nodes: state.nodes.map(n => (n.id === node ? { ...n, owner: null } : n)),
    rebellions: [...state.rebellions, rebellion],
    log: [...state.log, { turn: state.turn, type: 'rebellion-started', faction: f.id, region, nodeId: node, group: pick.id, defected }],
  }
}

/** Non-capital nodes of `f` in `region` with no squad of `f` standing there, in a seeded order. */
function seizable(state: GameState, f: Faction, region: RegionId, content: ContentPack): NodeId[] {
  const guarded = new Set(f.squads.filter(s => !s.voyage).map(s => s.nodeId))
  // One force per node: skip nodes another force already holds (e.g. a hideout, Codex I3).
  const nodes = state.nodes.filter(n => n.owner === f.id && n.regionId === region && content.capitals[region] !== n.id && !guarded.has(n.id) && !state.rebellions.some(r => r.nodeId === n.id)).map(n => n.id)
  const salt = hashSeed(state, 'order', f.id, region)
  return nodes.sort((a, b) => ((hashSeed(state, a) ^ salt) >>> 0) - ((hashSeed(state, b) ^ salt) >>> 0) || (a < b ? -1 : 1))
}

/** Month end, after stability: rebels rise below 30, a node defects below 10. */
export function checkRebels(state: GameState, content: ContentPack): GameState {
  const U = content.balance.unrest
  let s = state
  for (const f0 of state.factions) {
    if (f0.defeated) continue
    for (const [region, value] of Object.entries(f0.stability)) {
      const f = s.factions.find(x => x.id === f0.id)!
      const active = s.rebellions.some(r => r.kind === 'rebels' && r.against === f.id && content.nodeIndex[r.nodeId]?.regionId === region)
      const free = seizable(s, f, region, content)
      if (value < U.rebelThreshold && !active && free.length) s = raiseRebellion(s, f, region, free[0]!, false, content)
      else if (value < U.defectThreshold && free.length) s = raiseRebellion(s, f, region, free[0]!, true, content)
    }
  }
  return s
}

/**
 * After an invasion won against a rebel-held node: the force is broken; the faction it rose
 * against gains suppressBonus in that region.
 */
export function suppressAt(state: GameState, attacker: FactionId, node: NodeId, content: ContentPack): GameState {
  const r = rebellionAt(state, node)
  if (!r) return state
  let s: GameState = {
    ...state,
    rebellions: state.rebellions.filter(x => x.id !== r.id),
    log: [...state.log, { turn: state.turn, type: 'rebellion-suppressed', faction: attacker, nodeId: node, group: r.group, against: r.against }],
  }
  const region = content.nodeIndex[node]!.regionId
  if (r.kind === 'rebels' && r.against === attacker) s = addStability(s, attacker, region, content.balance.unrest.rebels.suppressBonus, content)
  else if (r.kind === 'uprising' || r.kind === 'great-uprising') s = afterUprisingSuppressed(s, attacker, r, content)
  else if (r.kind === 'hideout' && r.against) s = hideoutRemoved(s, r.against, node, attacker)
  return s
}
