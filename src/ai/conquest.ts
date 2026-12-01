/**
 * Placeholder conquest policy (phase 4C) so a sim game can run to its end. Phase 6 replaces it.
 *  - Acts once past the elite four, or earlier to retake nodes of its own region / put down its rebels.
 *  - Keeps squads full: the best battle-ready pokemon not yet in a squad (at least 3 per squad).
 *  - Each squad: invade the weakest eligible adjacent enemy node it can beat (own capital first),
 *    else step through own territory toward the nearest frontier node or port.
 */
import type { ContentPack } from '../content/load.ts'
import type { Command, Faction, FactionId, GameState, NodeId, Squad } from '../core/types.ts'
import { recommendFormation } from '../systems/battle/deploy.ts'
import { defendersAt, topLevel } from '../systems/conquest/invade.ts'
import { seaNeighbours, squadCap } from '../systems/conquest/squads.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'
import { adjacentNodes } from '../systems/league/army.ts'
import { canBattle } from '../systems/roster/recovery.ts'

const MIN_SQUAD = 3
/** Attack only when the squad's average level is at least this share of the defenders'. */
const CONFIDENCE = 0.95

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const factionOf = (s: GameState, id: FactionId) => s.factions.find(f => f.id === id)!
const ownerOf = (s: GameState, n: NodeId) => s.nodes.find(x => x.id === n)?.owner ?? null

function tryCommand(s: GameState, cmd: Command, content: ContentPack): GameState | null {
  return commandBlocker(s, cmd, content) === null ? issueCommand(s, cmd, content) : null
}

/** The first squad is the strike squad: refilled each month with the best ready pokemon. */
function refreshStrike(state: GameState, content: ContentPack, faction: FactionId): GameState {
  const f = factionOf(state, faction)
  const strike = f.squads[0]
  if (!strike || strike.voyage) return state
  const best = f.pokemon.filter(p => canBattle(p, state.turn))
    .sort((a, b) => b.level - a.level || byId(a.id, b.id))
    .slice(0, content.balance.conquest.maxSquadSize)
  if (best.length < MIN_SQUAD) return state
  // Take the best ones out of the other squads first (a squad left empty is disbanded).
  let s = state
  for (const q of f.squads.slice(1)) {
    if (q.voyage) continue
    const keep = q.pokemonIds.filter(id => !best.some(b => b.id === id))
    if (keep.length === q.pokemonIds.length) continue
    s = keep.length
      ? tryCommand(s, { type: 'set-squad', faction, squadId: q.id, pokemonIds: keep }, content) ?? s
      : tryCommand(s, { type: 'disband-squad', faction, squadId: q.id }, content) ?? s
  }
  const ids = best.filter(b => !factionOf(s, faction).squads.slice(1).some(q => q.pokemonIds.includes(b.id))).map(b => b.id)
  return ids.length >= MIN_SQUAD ? tryCommand(s, { type: 'set-squad', faction, squadId: strike.id, pokemonIds: ids }, content) ?? s : s
}

function fillSquads(state: GameState, content: ContentPack, faction: FactionId): GameState {
  let s = state
  const f = factionOf(s, faction)
  const max = content.balance.conquest.maxSquadSize
  const taken = new Set(f.squads.flatMap(q => q.pokemonIds))
  const free = f.pokemon.filter(p => !taken.has(p.id) && canBattle(p, s.turn)).sort((a, b) => b.level - a.level || byId(a.id, b.id))
  for (let i = f.squads.length; i < squadCap(f, content) && free.length >= MIN_SQUAD; i++) {
    const members = free.splice(0, max).map(p => p.id)
    s = tryCommand(s, { type: 'form-squad', faction, pokemonIds: members }, content) ?? s
  }
  return s
}

/** Strength = average level of the squad's six best ready members. */
function squadLevel(f: Faction, sq: Squad, turn: number): { level: number; ready: { pokemonId: string; species: string }[] } {
  const mons = sq.pokemonIds.map(id => f.pokemon.find(p => p.id === id)!).filter(p => p && canBattle(p, turn)).sort((a, b) => b.level - a.level)
  const top = mons.slice(0, 6)
  const level = top.length ? top.reduce((a, p) => a + p.level, 0) / top.length : 0
  return { level, ready: mons.map(p => ({ pokemonId: p.id, species: p.species })) }
}

function defenderLevel(s: GameState, node: NodeId, content: ContentPack): number {
  const d = defendersAt(s, node, content)
  if (d.garrison.length) return d.garrison[0]!.level
  const f = factionOf(s, d.faction!)
  const lv = d.stationed.map(o => f.pokemon.find(p => p.id === o.pokemonId)!.level)
  return lv.reduce((a, b) => a + b, 0) / lv.length
}

/** Nodes it may attack now from `node` (enemy-owned, eligible), own capital first, weakest next. */
function targetsFrom(s: GameState, content: ContentPack, f: Faction, node: NodeId): NodeId[] {
  const near = [...adjacentNodes(node, content), ...seaNeighbours(node, content)]
  const eligible = near.filter(n => {
    const owner = ownerOf(s, n)
    // Own hideouts (forced quest event) are stormed even though the node is ours (phase 5C).
    if (s.rebellions.some(r => r.nodeId === n && r.kind === 'hideout' && r.against === f.id)) return true
    if (owner === f.id) return false
    // Own rebels may always be put down (phase 5A).
    if (s.rebellions.some(r => r.nodeId === n && (r.against === f.id || r.kind === 'uprising' || r.kind === 'great-uprising'))) return true
    // Truce during an uprising: no attacks on other factions (U8).
    if (owner !== null && s.rebellions.some(r => (r.kind === 'uprising' || r.kind === 'great-uprising'))) return false
    return content.nodeIndex[n]!.regionId === f.id || f.league.eliteFourCleared
  })
  const capital = content.capitals[f.id]
  return eligible.sort((a, b) => Number(b === capital) - Number(a === capital) || defenderLevel(s, a, content) - defenderLevel(s, b, content) || byId(a, b))
}

/** First step through own nodes toward the closest node that has a target (BFS), or null. */
function stepToFrontier(s: GameState, content: ContentPack, f: Faction, from: NodeId): NodeId | null {
  const prev = new Map<NodeId, NodeId>([[from, from]])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    if (cur !== from && targetsFrom(s, content, f, cur).length) {
      let node = cur
      while (prev.get(node) !== from) node = prev.get(node)!
      return node
    }
    for (const n of [...adjacentNodes(cur, content)].sort(byId)) {
      if (prev.has(n) || ownerOf(s, n) !== f.id) continue
      prev.set(n, cur)
      queue.push(n)
    }
  }
  return null
}

export function playConquest(state: GameState, content: ContentPack, faction: FactionId): GameState {
  let s = state
  const f0 = factionOf(s, faction)
  const ownLost = s.nodes.some(n => n.regionId === faction && n.owner !== faction)
  const rebels = s.rebellions.some(r => r.against === faction || (r.kind === 'uprising' || r.kind === 'great-uprising'))
  if (f0.defeated || (!f0.league.eliteFourCleared && !ownLost && !rebels)) return s
  s = fillSquads(s, content, faction)
  s = refreshStrike(s, content, faction)
  for (const sq of factionOf(s, faction).squads) {
    const f = factionOf(s, faction)
    if (sq.voyage || sq.movedTurn === s.turn) continue
    const { level, ready } = squadLevel(f, sq, s.turn)
    if (ready.length === 0) continue
    const units = recommendFormation(ready, 'attacker', 'war', content)
    let acted = false
    for (const target of targetsFrom(s, content, f, sq.nodeId)) {
      if (level < defenderLevel(s, target, content) * CONFIDENCE) continue
      const next = tryCommand(s, { type: 'invade', faction, squadId: sq.id, target, tactic: 'aggressive', units }, content)
      if (next) {
        s = next
        acted = true
        break
      }
    }
    if (acted) continue
    const step = stepToFrontier(s, content, f, sq.nodeId)
    if (step) s = tryCommand(s, { type: 'move-squad', faction, squadId: sq.id, to: step }, content) ?? s
  }
  return s
}

/** Average top-6 level (re-exported for sim reports). */
export { topLevel }
