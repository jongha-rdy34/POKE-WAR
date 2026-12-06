/**
 * roster: monthly wild encounters and capture (SPEC 포획).
 * Encounters are drawn at month end for the next month; unresolved ones expire.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Balance, Species } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { chance, int, pick, weighted, type Draw, type RngState } from '../../core/rng.ts'
import type { Command, Encounter, Faction, GameEvent, GameState } from '../../core/types.ts'
import { buildingLevel, canAfford, payCost, nodeLevelCost } from '../economy/buildings.ts'
import { addPokemon, encounterGender, rosterCap, rosterCount } from './pokemon.ts'
import { adjacentNodes } from '../league/army.ts'
import { topLevel } from '../conquest/invade.ts'

/**
 * SPEC-delta-playtest1 R2: wild level from the faction's top-6 average level (its own, for the AI
 * too) plus an offset; a rare strong tail. 1…100.
 */
export function wildLevel(rng: RngState, average: number, balance: Balance): Draw<number> {
  const W = balance.capture.wild
  const tail = chance(rng, W.tailChance)
  const [lo, hi] = tail.value ? W.tail : W.offset
  const off = int(tail.rng, lo, hi)
  return { value: Math.max(1, Math.min(100, Math.round(average) + off.value)), rng: off.rng }
}

/**
 * The form a wild species takes at `level` (R2): it follows plain level evolutions (no other
 * condition) it would already have reached; a branch is picked by the RNG.
 */
export function wildForm(rng: RngState, species: string, level: number, content: ContentPack): Draw<string> {
  let sp = species
  let r = rng
  for (let guard = 0; guard < 4; guard++) {
    const links = content.species[sp]!.evolution.to.filter(l => l.trigger === 'level' && !l.conditions && l.minLevel !== undefined && l.minLevel <= level && content.species[l.species])
    if (!links.length) break
    const p = pick(r, links)
    r = p.rng
    sp = p.value.species
  }
  return { value: sp, rng: r }
}

/**
 * SPEC-delta-playtest1 R1: nodes where wild pokemon can be met (owned ones only) — the trainer's
 * start node, nodes whose gym the faction cleared, gym-less nodes next to one of those, and nodes
 * taken in other regions.
 */
export function openNodes(state: GameState, faction: string, content: ContentPack): Set<string> {
  const f = state.factions.find(x => x.id === faction)!
  const owned = new Set(state.nodes.filter(n => n.owner === faction).map(n => n.id))
  const gymNodes = new Set(Object.values(content.leagues).flatMap(l => l.gyms.map(g => g.nodeId)))
  const cleared = new Set(Object.values(content.leagues).flatMap(l => l.gyms.filter(g => f.league.gymsBeaten.includes(g.id)).map(g => g.nodeId)))
  const base = new Set<string>([f.homeNodeId, ...cleared, ...state.nodes.filter(n => n.owner === faction && n.regionId !== faction).map(n => n.id)])
  const open = new Set<string>()
  for (const n of base) {
    if (owned.has(n)) open.add(n)
    for (const m of content.nodeIndex[n] ? adjacentNodes(n, content) : []) if (owned.has(m) && !gymNodes.has(m)) open.add(m)
  }
  return open
}

/** Replaces all open encounters with a fresh draw for every faction. */
export function generateEncounters(state: GameState, content: ContentPack, monthsElapsed: number): GameState {
  const c = content.balance.capture
  let rng = state.rng
  const log: GameEvent[] = [...state.log]
  const encounters: Encounter[] = []

  for (const f of state.factions) {
    const stale = state.encounters.filter(e => e.faction === f.id).length
    if (stale > 0) log.push({ turn: state.turn, type: 'encounters-expired', faction: f.id, count: stale })
    const open = openNodes(state, f.id, content)
    const owned = state.nodes.filter(n => open.has(n.id) && (content.encounters[n.id]?.length ?? 0) > 0)
    if (owned.length === 0) continue
    const average = topLevel(state, f.id)

    let i = 0
    const drawAt = (nodeId: string, guaranteed: boolean, onlyWanted = false) => {
      // playtest-2 W: wanted species weigh ×wantedWeight. playtest-7 C2: the random event draws
      // among the wanted species alone, with their table weights.
      const wanted = f.wanted[nodeId] ?? []
      const table = content.encounters[nodeId]!
      const pool = onlyWanted ? table.filter(e => wanted.includes(e.species)).map(e => ({ item: e, weight: e.weight }))
        : table.map(e => ({ item: e, weight: wanted.includes(e.species) ? e.weight * c.wantedWeight : e.weight }))
      const entry = weighted(rng, pool)
      const level = wildLevel(entry.rng, average, content.balance)
      const form = wildForm(level.rng, entry.value.species, level.value, content)
      rng = form.rng
      const id = `en-${monthsElapsed}-${f.id}-${i++}`
      encounters.push({ id, faction: f.id, nodeId, species: form.value, level: level.value, guaranteed, gender: encounterGender(state.seed, id, form.value, content) })
    }
    // SPEC-delta-balance-capture §5: each open node gives `level` encounters a month.
    for (const n of owned) for (let k = 0; k < n.level; k++) drawAt(n.id, false)
    const special = chance(rng, c.guaranteedEventChance)
    rng = special.rng
    if (special.value) {
      // playtest-7 C2: with wanted species anywhere open, the event is one of them (a wanted node at
      // random, then a wanted species by table weight); with none, any species as before. AI alike.
      const wantedNodes = owned.filter(n => (f.wanted[n.id] ?? []).some(sp => content.encounters[n.id]!.some(e => e.species === sp)))
      const node = pick(rng, wantedNodes.length ? wantedNodes : owned)
      rng = node.rng
      drawAt(node.value.id, true, wantedNodes.length > 0)
    }
  }
  return { ...state, rng, encounters, log }
}

/** Month end, after ownership settled: encounters on nodes that are no longer open for their faction go. */
export function pruneEncounters(state: GameState, content: ContentPack): GameState {
  const open = new Map(state.factions.map(f => [f.id, openNodes(state, f.id, content)]))
  const encounters = state.encounters.filter(e => open.get(e.faction)?.has(e.nodeId))
  return encounters.length === state.encounters.length ? state : { ...state, encounters }
}

/** Encounters this faction gets each month (sum of open node levels with an encounter table). */
export function monthlyEncounterSlots(state: GameState, factionId: string, content: ContentPack): number {
  const open = openNodes(state, factionId, content)
  return state.nodes.filter(n => open.has(n.id) && (content.encounters[n.id]?.length ?? 0) > 0).reduce((a, n) => a + n.level, 0)
}

export function captureChance(species: Species, faction: Faction, content: ContentPack): number {
  const c = content.balance.capture
  const bonus = content.balance.regions[faction.id]?.captureBonus ?? 0
  const base = c.floor + (c.ceiling - c.floor) * (species.captureRate / 255)
  const shop = buildingLevel(faction, 'friendly-shop') * c.shopBonusPerLevel
  return Math.min(1, base * c.ballModifier * (1 + bonus) + shop)
}

type UpgradeNode = Extract<Command, { type: 'upgrade-node' }>

export const upgradeNode: CommandHandler<UpgradeNode> = {
  validate(state, cmd, content) {
    const node = state.nodes.find(n => n.id === cmd.nodeId)
    if (!node) return `unknown node "${cmd.nodeId}"`
    if (node.owner !== cmd.faction) return 'node is not yours'
    // docs/design/08-playtest-2.md C2: a node not yet opened (gym still standing) cannot be raised.
    if (!openNodes(state, cmd.faction, content).has(cmd.nodeId)) return 'the node is closed'
    const f = state.factions.find(x => x.id === cmd.faction)!
    const cost = nodeLevelCost(f, node.level, content)
    if (!cost) return `already at max level ${content.balance.capture.nodeLevelCosts.length + 1}`
    if (!canAfford(f.resources, cost)) return 'not enough resources'
    return null
  },
  apply(state, cmd, content) {
    const node = state.nodes.find(n => n.id === cmd.nodeId)!
    const cost = nodeLevelCost(state.factions.find(x => x.id === cmd.faction)!, node.level, content)!
    return {
      ...state,
      nodes: state.nodes.map(n => (n.id === cmd.nodeId ? { ...n, level: n.level + 1 } : n)),
      factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, resources: payCost(f.resources, cost) } : f)),
      log: [...state.log, { turn: state.turn, type: 'node-upgraded', faction: cmd.faction, nodeId: cmd.nodeId, level: node.level + 1 }],
    }
  },
}

type Attempt = Extract<Command, { type: 'attempt-capture' }>
type Skip = Extract<Command, { type: 'skip-encounter' }>

function ownEncounter(state: GameState, cmd: Attempt | Skip): Encounter | undefined {
  return state.encounters.find(e => e.id === cmd.encounterId && e.faction === cmd.faction)
}

export const attemptCapture: CommandHandler<Attempt> = {
  validate(state, cmd, content) {
    const enc = ownEncounter(state, cmd)
    if (!enc) return `no open encounter "${cmd.encounterId}" for this faction`
    // The node may have closed since the draw (lost, rebels, uprising; Codex review #4-1).
    if (!openNodes(state, cmd.faction, content).has(enc.nodeId)) return 'the node is closed'
    const f = state.factions.find(x => x.id === cmd.faction)!
    if ((f.resources.pokeballs ?? 0) < 1) return 'not enough pokeballs'
    if (rosterCount(f, content) >= rosterCap(f, content.balance)) return 'roster full'
    return null
  },
  apply(state, cmd, content) {
    const enc = ownEncounter(state, cmd)!
    const faction = state.factions.find(f => f.id === cmd.faction)!
    const roll = chance(state.rng, captureChance(content.species[enc.species]!, faction, content))
    const success = enc.guaranteed || roll.value
    let s: GameState = {
      ...state,
      rng: roll.rng,
      encounters: state.encounters.filter(e => e.id !== enc.id),
      factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, resources: { ...f.resources, pokeballs: f.resources.pokeballs! - 1 } } : f)),
    }
    if (!success) return { ...s, log: [...s.log, { turn: s.turn, type: 'capture-failed', faction: cmd.faction, species: enc.species, level: enc.level }] }
    const added = addPokemon(s, cmd.faction, enc.species, enc.level, content, enc.gender)
    s = added.state
    return { ...s, log: [...s.log, { turn: s.turn, type: 'capture-succeeded', faction: cmd.faction, species: enc.species, level: enc.level, pokemonId: added.pokemonId! }] }
  },
}

type SetWanted = Extract<Command, { type: 'set-wanted' }>

/** Encounter odds at `nodeId` for `faction` with its wanted species weighed in (playtest-2 C1, W). */
export function encounterOdds(state: GameState, faction: string, nodeId: string, content: ContentPack): { species: string; minLevel: number; maxLevel: number; chance: number; wanted: boolean }[] {
  const wanted = state.factions.find(f => f.id === faction)?.wanted[nodeId] ?? []
  const table = content.encounters[nodeId] ?? []
  const weights = table.map(e => (wanted.includes(e.species) ? e.weight * content.balance.capture.wantedWeight : e.weight))
  const total = weights.reduce((a, w) => a + w, 0) || 1
  return table.map((e, i) => ({ species: e.species, minLevel: e.minLevel, maxLevel: e.maxLevel, chance: weights[i]! / total, wanted: wanted.includes(e.species) }))
}

/** Why `species` cannot be the wanted list of `nodeId` (playtest-2 W), or null. */
export function wantedProblem(state: GameState, faction: string, nodeId: string, species: readonly string[], content: ContentPack): string | null {
  if (!content.nodeIndex[nodeId]) return `unknown node "${nodeId}"`
  if (!openNodes(state, faction, content).has(nodeId)) return 'the node is closed'
  if (species.length > content.balance.capture.wantedMax) return `at most ${content.balance.capture.wantedMax} wanted species per node`
  if (new Set(species).size !== species.length) return 'a wanted species is listed twice'
  const table = new Set((content.encounters[nodeId] ?? []).map(e => e.species))
  const stranger = species.find(sp => !table.has(sp))
  return stranger ? `"${stranger}" does not appear at this node` : null
}

export const setWanted: CommandHandler<SetWanted> = {
  validate: (state, cmd, content) => wantedProblem(state, cmd.faction, cmd.nodeId, cmd.species, content),
  apply: (state, cmd) => ({
    ...state,
    factions: state.factions.map(f => {
      if (f.id !== cmd.faction) return f
      const { [cmd.nodeId]: _old, ...rest } = f.wanted
      return { ...f, wanted: cmd.species.length ? { ...rest, [cmd.nodeId]: [...cmd.species] } : rest }
    }),
  }),
}

export const skipEncounter: CommandHandler<Skip> = {
  validate: (state, cmd) => (ownEncounter(state, cmd) ? null : `no open encounter "${cmd.encounterId}" for this faction`),
  apply: (state, cmd) => ({ ...state, encounters: state.encounters.filter(e => e.id !== cmd.encounterId) }),
}
