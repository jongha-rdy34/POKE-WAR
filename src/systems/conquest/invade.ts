/**
 * conquest C2: invasions. A squad attacks an adjacent node it does not own (over land at once,
 * across the sea when its voyage lands). Other regions need the elite four cleared; nodes of the
 * own region can always be retaken. Defenders: the owner's squads at the node, otherwise a
 * garrison drawn from the node's encounter table at owner's top-6 level × ratio (deterministic
 * from the seed, so the scouting preview equals the real battle). Defense building (home node)
 * and the Hoenn port trait reduce the damage defenders take. Winning takes the node.
 */
import { replayResult } from '../battle/replay.ts'
import type { ContentPack } from '../../content/load.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { createRng, weighted } from '../../core/rng.ts'
import type { BattleTactic as Tactic, Command, DeployOrder, FactionId, GameState, NodeId, PokemonInstance } from '../../core/types.ts'
import { applyBattleResult } from '../battle/apply.ts'
import { npcUnits, ownUnits, recommendFormation, validateDeploy } from '../battle/deploy.ts'
import { simulateBattle } from '../battle/simulate.ts'
import type { BattleLog, BattleSetup } from '../battle/types.ts'
import { buildingEffect } from '../economy/buildings.ts'
import { adjacentNodes } from '../league/army.ts'
import { canBattle } from '../roster/recovery.ts'
import { factionModifiers } from '../trainers/abilities.ts'
import { rebellionAt, suppressAt } from '../unrest/rebels.ts'
import { truceBetween } from '../unrest/uprising.ts'
import { factionOf, findSquad, ownerOf, patchSquad, removeSquad, sail, seaNeighbours, squadReady } from './squads.ts'

type Invade = Extract<Command, { type: 'invade' }>

/** Average level of a faction's six highest-level pokemon (garrison and AI scale). */
export function topLevel(state: GameState, faction: FactionId | null): number {
  const f = faction ? state.factions.find(x => x.id === faction) : undefined
  const top = (f?.pokemon ?? []).map(p => p.level).sort((a, b) => b - a).slice(0, 6)
  return top.length ? top.reduce((a, b) => a + b, 0) / top.length : 10
}

/** Hash of (seed, turn, node) → RNG seed: the garrison is known before the battle (scouting). */
function garrisonSeed(state: GameState, node: NodeId): number {
  let h = (state.seed ^ Math.imul(state.turn + 1, 0x27d4eb2d)) >>> 0
  for (let i = 0; i < node.length; i++) h = Math.imul(h ^ node.charCodeAt(i), 16777619) >>> 0
  return h
}

export interface Defenders {
  faction: FactionId | null
  /** Owned pokemon standing at the node (deploy orders on the defender side), or empty. */
  stationed: DeployOrder[]
  /** NPC garrison members when nobody is stationed. */
  garrison: { species: string; level: number }[]
}

/** Who defends `node` this month (also the scouting view of the UI). */
export function defendersAt(state: GameState, node: NodeId, content: ContentPack): Defenders {
  const owner = ownerOf(state, node)
  const g = content.balance.battle.grids.war!
  // Rebels or an uprising hold the node (phase 5): they fight as an NPC force.
  const held = rebellionAt(state, node)
  if (held) return { faction: null, stationed: [], garrison: held.units.map(u => ({ ...u })) }
  if (owner) {
    const f = factionOf(state, owner)
    const ids = f.squads.filter(s => s.nodeId === node && !s.voyage).flatMap(s => s.pokemonIds)
    const mons = ids.map(id => f.pokemon.find(p => p.id === id)).filter((p): p is PokemonInstance => !!p && canBattle(p, state.turn))
      .sort((a, b) => b.level - a.level).slice(0, g.maxUnits)
    if (mons.length) return { faction: owner, stationed: recommendFormation(mons.map(m => ({ pokemonId: m.id, species: m.species })), 'defender', 'war', content), garrison: [] }
  }
  const C = content.balance.conquest.garrison
  const table = content.encounters[node] ?? []
  const size = content.capitals[content.nodeIndex[node]?.regionId ?? ''] === node ? C.capitalSize : C.size
  const level = Math.max(1, Math.min(100, Math.round(topLevel(state, owner) * C.levelRatio)))
  let rng = createRng(garrisonSeed(state, node))
  const garrison: { species: string; level: number }[] = []
  for (let i = 0; i < size && table.length; i++) {
    const d = weighted(rng, table.map(e => ({ item: e.species, weight: e.weight })))
    rng = d.rng
    garrison.push({ species: d.value, level })
  }
  return { faction: owner, stationed: [], garrison }
}

/** Damage-taken factor for the defender: defense building at its home node, Hoenn port trait. */
export function defenseFactor(state: GameState, node: NodeId, content: ContentPack): number {
  const owner = ownerOf(state, node)
  if (!owner) return 1
  const f = factionOf(state, owner)
  const building = f.homeNodeId === node ? buildingEffect(f, 'defense', content) : 0
  const port = content.nodeIndex[node]?.node.port ? (content.balance.regions[owner]?.portDefenseBonus ?? 0) : 0
  return (1 - building) * (1 - port)
}

function eligibility(state: GameState, faction: FactionId, target: NodeId, content: ContentPack): string | null {
  const owner = ownerOf(state, target)
  const force = rebellionAt(state, target)
  // A hideout (forced quest event) occupies a node its owner still holds: the owner attacks it.
  if (force?.kind === 'hideout' && force.against === faction) return null
  if (owner === faction) return 'the node is already ours'
  const region = content.nodeIndex[target]?.regionId
  if (!region) return `unknown node "${target}"`
  // Rebels that rose against this faction may always be put down; uprisings by anyone (phase 5).
  if (force && (force.against === faction || force.kind === 'uprising' || force.kind === 'great-uprising')) return null
  // Uprising truce (plan U8, playtest-2 U): limited in time and to the regions touching the uprising.
  if (owner !== null && truceBetween(state, faction, owner, content)) return 'truce during an uprising'
  if (region !== faction && !factionOf(state, faction).league.eliteFourCleared) return 'invading another region needs the elite four cleared'
  return null
}

function ordersProblem(state: GameState, cmd: Pick<Invade, 'faction' | 'squadId' | 'units'>, content: ContentPack): string | null {
  const sq = findSquad(factionOf(state, cmd.faction), cmd.squadId)!
  const outside = cmd.units.find(u => !sq.pokemonIds.includes(u.pokemonId))
  if (outside) return `pokemon "${outside.pokemonId}" is not in the squad`
  return validateDeploy(state, cmd.faction, cmd.units, 'war', content)
}

export function validateInvade(state: GameState, cmd: Invade, content: ContentPack): string | null {
  const f = factionOf(state, cmd.faction)
  const ready = squadReady(state, f, cmd.squadId)
  if (ready) return ready
  const sq = findSquad(f, cmd.squadId)!
  const land = adjacentNodes(sq.nodeId, content).includes(cmd.target)
  const sea = seaNeighbours(sq.nodeId, content).includes(cmd.target)
  if (!land && !sea) return `"${cmd.target}" is not adjacent to the squad`
  return eligibility(state, cmd.faction, cmd.target, content) ?? ordersProblem(state, cmd, content)
}

/** The battle an invasion of `target` would fight (also used by the AI to predict it, A3). */
export function invasionSetup(state: GameState, faction: FactionId, target: NodeId, tactic: Tactic, attackers: BattleSetup['attacker']['units'], content: ContentPack): BattleSetup {
  const def = defendersAt(state, target, content)
  const f = factionOf(state, faction)
  const defenderUnits = def.stationed.length ? ownUnits(state, def.faction!, def.stationed) : npcUnits(def.garrison, 'defender', 'war', `garrison-${target}`, content)
  return {
    kind: 'war',
    attacker: { faction, commander: f.trainerId, tactic, modifiers: factionModifiers(f, content), units: [...attackers] },
    defender: {
      faction: def.faction, commander: def.faction ? factionOf(state, def.faction).trainerId : null, tactic: 'defensive',
      modifiers: def.faction ? factionModifiers(factionOf(state, def.faction), content, defenseFactor(state, target, content)) : { damageDealt: 1, damageTaken: defenseFactor(state, target, content) },
      units: defenderUnits,
    },
  }
}

/** A defender as anyone can scout it (C4): species, level and placement — never its current HP. */
export interface ScoutedDefender { species: string; level: number }

/** Public scouting view of `node` (UI panel and AI share it; plan-phase7 CR1 / A9). */
export function scoutDefenders(state: GameState, node: NodeId, content: ContentPack): { faction: FactionId | null; members: ScoutedDefender[]; stationed: boolean } {
  const d = defendersAt(state, node, content)
  if (!d.stationed.length) return { faction: d.faction, members: d.garrison.map(g => ({ species: g.species, level: g.level })), stationed: false }
  const owner = factionOf(state, d.faction!)
  return { faction: d.faction, members: d.stationed.map(o => owner.pokemon.find(p => p.id === o.pokemonId)!).map(p => ({ species: p.species, level: p.level })), stationed: true }
}

/**
 * The invasion battle as the attacker can know it in advance (AI prediction, CR1): the scouted
 * defenders at full HP in their recommended formation; the attacker's own units as they are.
 */
export function scoutedInvasionSetup(state: GameState, faction: FactionId, target: NodeId, tactic: Tactic, attackers: BattleSetup['attacker']['units'], content: ContentPack): BattleSetup {
  const real = invasionSetup(state, faction, target, tactic, attackers, content)
  const scout = scoutDefenders(state, target, content)
  return { ...real, defender: { ...real.defender, units: npcUnits(scout.members, 'defender', 'war', `scout-${target}`, content).map((u, i) => ({ ...u, cell: real.defender.units[i]?.cell ?? u.cell, role: real.defender.units[i]?.role ?? u.role })) } }
}

/**
 * playtest-7 C6: battles kept for the story screen's replay — every fight for a capital, and the
 * player's own invasions and defences (a 36-month game keeps a few dozen, about 2 KB each).
 */
function decisive(state: GameState, attacker: FactionId, defender: FactionId | null, target: NodeId, content: ContentPack): boolean {
  if (Object.values(content.capitals).includes(target)) return true
  const player = state.factions.find(f => f.controller === 'player')?.id
  return player !== undefined && (attacker === player || defender === player)
}

/** Fights for `target` with a squad standing next to it; applies the outcome. */
export function resolveInvasion(state: GameState, faction: FactionId, squadId: string, target: NodeId, tactic: Tactic, units: readonly DeployOrder[], content: ContentPack): { state: GameState; log: BattleLog | null } {
  const def = defendersAt(state, target, content)
  const champion = factionOf(state, faction).league.champion
  const attackers = ownUnits(state, faction, units)
  let s = patchSquad(state, faction, squadId, x => ({ ...x, movedTurn: state.turn }))
  if (attackers.length === 0) return { state: s, log: null }
  const setup = invasionSetup(state, faction, target, tactic, attackers, content)
  const replay = decisive(state, faction, def.faction, target, content) ? { setup, rng: s.rng } : null
  const out = simulateBattle(setup, s.rng, content)
  s = applyBattleResult({ ...s, rng: out.rng }, out.log, { attacker: faction, defender: def.faction }, content)
  const won = out.log.result.winner === 'attacker'
  const kept = replay ? { ...replay, result: replayResult(out.log) } : null
  s = { ...s, log: [...s.log, { turn: s.turn, type: 'invasion', faction, defender: def.faction, nodeId: target, won, champion, garrison: def.stationed.length === 0 && !rebellionAt(state, target), ...(kept ? { replay: kept } : {}) }] }
  if (won) s = captureNode(suppressAt(s, faction, target, content), faction, squadId, target)
  return { state: s, log: out.log }
}

/** The node changes hands; the winning squad moves in; defending squads there are broken up. */
export function captureNode(state: GameState, faction: FactionId, squadId: string, node: NodeId): GameState {
  const from = ownerOf(state, node)
  let s: GameState = { ...state, nodes: state.nodes.map(n => (n.id === node ? { ...n, owner: faction } : n)) }
  s = patchSquad(s, faction, squadId, x => ({ ...x, nodeId: node, voyage: null }))
  // Storming an own hideout: ownership does not change, so nobody's squads are broken up (Codex I1).
  if (from === faction) return s
  if (from) for (const sq of factionOf(s, from).squads.filter(x => x.nodeId === node && !x.voyage)) s = removeSquad(s, from, sq.id, true)
  return { ...s, log: [...s.log, { turn: s.turn, type: 'node-captured', faction, nodeId: node, from }] }
}

export function invadeWithLog(state: GameState, cmd: Invade, content: ContentPack): { state: GameState; log: BattleLog | null } {
  const sq = findSquad(factionOf(state, cmd.faction), cmd.squadId)!
  if (adjacentNodes(sq.nodeId, content).includes(cmd.target)) {
    return resolveInvasion(state, cmd.faction, cmd.squadId, cmd.target, cmd.tactic, cmd.units, content)
  }
  return { state: sail(state, cmd.faction, cmd.squadId, cmd.target, { tactic: cmd.tactic, units: cmd.units }, content), log: null }
}

export const invade: CommandHandler<Invade> = {
  validate: validateInvade,
  apply: (state, cmd, content) => invadeWithLog(state, cmd, content).state,
}

/**
 * Month-end (movement-battle phase): voyages due this month land. An own port is simply reached;
 * an enemy port is invaded with the orders given at departure. A failed landing returns the squad
 * to the port it left.
 */
export function landVoyages(state: GameState, content: ContentPack): GameState {
  let s = state
  for (const f of state.factions) {
    for (const sq of f.squads) {
      if (!sq.voyage || sq.voyage.arriveTurn > s.turn) continue
      const v = sq.voyage
      if (ownerOf(s, v.to) === f.id) {
        s = patchSquad(s, f.id, sq.id, x => ({ ...x, nodeId: v.to, voyage: null }))
        s = { ...s, log: [...s.log, { turn: s.turn, type: 'squad-moved', faction: f.id, squadId: sq.id, from: sq.nodeId, to: v.to }] }
        continue
      }
      const units = v.units.filter(u => sq.pokemonIds.includes(u.pokemonId))
      const allowed = eligibility(s, f.id, v.to, content) === null
      s = patchSquad(s, f.id, sq.id, x => ({ ...x, voyage: null }))
      if (allowed) s = resolveInvasion(s, f.id, sq.id, v.to, v.tactic, units, content).state
    }
  }
  return s
}
