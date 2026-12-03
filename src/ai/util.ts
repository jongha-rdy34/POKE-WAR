/** Shared helpers for the AI domains. */
import type { ContentPack } from '../content/load.ts'
import type { Command, Faction, FactionId, GameState, NodeId, PokemonInstance } from '../core/types.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'
import { seaNeighbours } from '../systems/conquest/squads.ts'
import { adjacentNodes } from '../systems/league/army.ts'
import { canBattle } from '../systems/roster/recovery.ts'

/** Locale-independent id order (review N12). */
export const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
export const factionOf = (s: GameState, id: FactionId): Faction => s.factions.find(f => f.id === id)!
export const ownerOf = (s: GameState, n: NodeId) => s.nodes.find(x => x.id === n)?.owner ?? null

/** Issues `cmd` when valid; null otherwise (the planner then tries its next candidate). */
export function tryCommand(s: GameState, cmd: Command, content: ContentPack): GameState | null {
  return commandBlocker(s, cmd, content) === null ? issueCommand(s, cmd, content) : null
}

/** Battle-ready pokemon, strongest first. */
export function readyMons(s: GameState, f: Faction): PokemonInstance[] {
  // Trainees count as ready: a squad taking one ends its training (playtest-2 T).
  return f.pokemon.filter(p => canBattle(p, s.turn)).sort((a, b) => b.level - a.level || byId(a.id, b.id))
}

/** Sum of base stats (species strength). */
export const bst = (species: string, content: ContentPack) => {
  const b = content.species[species]!.baseStats
  return b.hp + b.attack + b.defense + b.spAttack + b.spDefense + b.speed
}

/** Best base-stat total reachable by evolving (potential). */
export function potential(species: string, content: ContentPack, seen = new Set<string>()): number {
  if (seen.has(species)) return 0
  seen.add(species)
  const to = content.species[species]!.evolution.to.map(l => l.species).filter(x => content.species[x])
  return Math.max(bst(species, content), ...to.map(x => potential(x, content, seen)))
}

/** Value of a pokemon to the roster: potential strength scaled by its level. */
export const monValue = (species: string, level: number, content: ContentPack) => potential(species, content) * (0.5 + level / 100)

/**
 * First step from `from` through own nodes toward a node from which `goal` is reachable
 * (`goal` itself or a neighbour of it); null when already there or no path (BFS, sorted).
 */
export function stepToward(s: GameState, content: ContentPack, faction: FactionId, from: NodeId, goal: NodeId): NodeId | null {
  const near = (n: NodeId) => n === goal || adjacentNodes(n, content).includes(goal)
  if (near(from)) return null
  const prev = new Map<NodeId, NodeId>([[from, from]])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    if (cur !== from && near(cur)) {
      let node = cur
      while (prev.get(node) !== from) node = prev.get(node)!
      return node
    }
    for (const n of [...adjacentNodes(cur, content)].sort(byId)) {
      if (prev.has(n) || ownerOf(s, n) !== faction) continue
      prev.set(n, cur)
      queue.push(n)
    }
  }
  return null
}

/** Battle-ready members of a squad, strongest first. */
export function squadReadyMons(s: GameState, f: Faction, squadId: string): PokemonInstance[] {
  const sq = f.squads.find(q => q.id === squadId)
  return sq ? readyMons(s, f).filter(p => sq.pokemonIds.includes(p.id)) : []
}

/** First step from `from` onto `goal` (an own node) through own, force-free nodes by land or sea; null when there or unreachable. */
export function pathStep(s: GameState, content: ContentPack, faction: FactionId, from: NodeId, goal: NodeId): NodeId | null {
  if (from === goal) return null
  const prev = new Map<NodeId, NodeId>([[from, from]])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    if (cur === goal) break
    for (const n of [...adjacentNodes(cur, content), ...seaNeighbours(cur, content)].sort(byId)) {
      if (prev.has(n) || ownerOf(s, n) !== faction || s.rebellions.some(r => r.nodeId === n)) continue
      prev.set(n, cur)
      queue.push(n)
    }
  }
  if (!prev.has(goal)) return null
  let node = goal
  while (prev.get(node) !== from) node = prev.get(node)!
  return node
}

/**
 * The league squad (R4: the old main party): the first squad, refreshed with the best ready
 * pokemon. A candidate that keeps it full (or forms it) when it differs.
 */
export function leagueSquadRefresh(s: GameState, content: ContentPack, faction: FactionId): GameState | null {
  const f = factionOf(s, faction)
  const best = readyMons(s, f).slice(0, content.balance.conquest.maxSquadSize).map(p => p.id)
  if (!best.length) return null
  const first = f.squads[0]
  if (!first) return tryCommand(s, { type: 'form-squad', faction, pokemonIds: best }, content)
  if (first.voyage) return null
  let st = s
  // Free the picks from the other squads first (an emptied squad is disbanded).
  for (const q of f.squads.slice(1)) {
    if (q.voyage) continue
    const keep = q.pokemonIds.filter(id => !best.includes(id))
    if (keep.length === q.pokemonIds.length) continue
    st = (keep.length ? tryCommand(st, { type: 'set-squad', faction, squadId: q.id, pokemonIds: keep }, content) : tryCommand(st, { type: 'disband-squad', faction, squadId: q.id }, content)) ?? st
  }
  const ids = best.filter(id => !factionOf(st, faction).squads.slice(1).some(q => q.pokemonIds.includes(id)))
  if (ids.length && [...ids].sort().join() !== [...first.pokemonIds].sort().join()) st = tryCommand(st, { type: 'set-squad', faction, squadId: first.id, pokemonIds: ids }, content) ?? st
  return st === s ? null : st
}
