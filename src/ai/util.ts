/** Shared helpers for the AI domains. */
import type { ContentPack } from '../content/load.ts'
import type { Command, Faction, FactionId, GameState, NodeId, PokemonInstance } from '../core/types.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'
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
