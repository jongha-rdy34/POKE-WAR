/**
 * conquest C1: war squads (SPEC 부대). The trainer commands up to 10 pokemon per squad; a faction
 * may field 2 squads, 3 after the elite four, 4 as champion. Squads move one node a month over
 * land and in-region water routes; between regions they sail from port to port and arrive after
 * `seaTravelTurns` months (Hoenn trait: one month less).
 */
import { gainExp } from '../roster/evolution.ts'
import { withTraining } from '../roster/training.ts'
import type { ContentPack } from '../../content/load.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, DeployOrder, Faction, FactionId, GameState, NodeId, Squad } from '../../core/types.ts'
import { adjacentNodes } from '../league/army.ts'

export function squadCap(f: Faction, content: ContentPack): number {
  const c = content.balance.conquest.squadCap
  return f.league.champion ? c.champion : f.league.eliteFourCleared ? c.eliteFour : c.base
}

/** Cross-region sea links from a port (connections.json, kind sea). */
export function seaNeighbours(node: NodeId, content: ContentPack): NodeId[] {
  return content.connections.filter(e => e.kind === 'sea').flatMap(e => (e.from === node ? [e.to] : e.to === node ? [e.from] : []))
}

/** Months a voyage takes for this faction (at least 1). */
export function seaTravelTurns(faction: FactionId, content: ContentPack): number {
  const cut = content.balance.regions[faction]?.seaTravelTurnReduction ?? 0
  return Math.max(1, content.balance.conquest.seaTravelTurns - cut)
}

export const factionOf = (state: GameState, id: FactionId): Faction => state.factions.find(f => f.id === id)!
export const ownerOf = (state: GameState, node: NodeId): FactionId | null => state.nodes.find(n => n.id === node)?.owner ?? null
export const findSquad = (f: Faction, squadId: string): Squad | undefined => f.squads.find(s => s.id === squadId)

export function patchFaction(state: GameState, id: FactionId, fn: (f: Faction) => Faction): GameState {
  return { ...state, factions: state.factions.map(f => (f.id === id ? fn(f) : f)) }
}

export function patchSquad(state: GameState, faction: FactionId, squadId: string, fn: (s: Squad) => Squad): GameState {
  return patchFaction(state, faction, f => ({ ...f, squads: f.squads.map(s => (s.id === squadId ? fn(s) : s)) }))
}

/** Rejection reason for a member list (null = ok). `self` is the squad being edited. */
function membersProblem(f: Faction, pokemonIds: readonly string[], content: ContentPack, self?: string): string | null {
  const max = content.balance.conquest.maxSquadSize
  if (pokemonIds.length === 0) return 'choose at least one pokemon'
  if (pokemonIds.length > max) return `at most ${max} pokemon`
  const seen = new Set<string>()
  for (const id of pokemonIds) {
    if (!f.pokemon.some(p => p.id === id)) return `unknown pokemon "${id}"`
    if (seen.has(id)) return `pokemon "${id}" chosen twice`
    seen.add(id)
    if (f.squads.some(s => s.id !== self && s.pokemonIds.includes(id))) return `pokemon "${id}" is in another squad`
  }
  return null
}

/** Where a new squad forms: the home node if still ours, else the first node we own. */
function musterNode(state: GameState, f: Faction): NodeId | null {
  if (ownerOf(state, f.homeNodeId) === f.id) return f.homeNodeId
  return state.nodes.find(n => n.owner === f.id)?.id ?? null
}

type Form = Extract<Command, { type: 'form-squad' }>
export const formSquad: CommandHandler<Form> = {
  validate(state, cmd, content) {
    const f = factionOf(state, cmd.faction)
    const cap = squadCap(f, content)
    if (f.squads.length >= cap) return `squad limit ${cap} reached`
    if (!musterNode(state, f)) return 'no territory to muster a squad'
    return membersProblem(f, cmd.pokemonIds, content)
  },
  apply(state, cmd) {
    const f = factionOf(state, cmd.faction)
    const id = `sq-${f.id}-${f.nextSquadId}`
    const nodeId = musterNode(state, f)!
    const squad: Squad = { id, nodeId, pokemonIds: [...cmd.pokemonIds], movedTurn: null, challengedTurn: null, voyage: null }
    // A pokemon joining a squad leaves its training slot (playtest-2 T).
    const s = patchFaction(state, f.id, x => ({ ...x, squads: [...x.squads, squad], nextSquadId: x.nextSquadId + 1, ...withTraining(x, x.training.filter(id => !cmd.pokemonIds.includes(id)), state.turn) }))
    return { ...s, log: [...s.log, { turn: s.turn, type: 'squad-formed', faction: f.id, squadId: id, nodeId }] }
  },
}

type SetSquad = Extract<Command, { type: 'set-squad' }>
export const setSquad: CommandHandler<SetSquad> = {
  validate(state, cmd, content) {
    const f = factionOf(state, cmd.faction)
    const sq = findSquad(f, cmd.squadId)
    if (!sq) return `unknown squad "${cmd.squadId}"`
    if (sq.voyage) return 'the squad is at sea'
    return membersProblem(f, cmd.pokemonIds, content, sq.id)
  },
  apply(state, cmd) {
    const s = patchSquad(state, cmd.faction, cmd.squadId, q => ({ ...q, pokemonIds: [...cmd.pokemonIds] }))
    return patchFaction(s, cmd.faction, f => (f.training.some(id => cmd.pokemonIds.includes(id)) ? { ...f, ...withTraining(f, f.training.filter(id => !cmd.pokemonIds.includes(id)), state.turn) } : f))
  },
}

type Disband = Extract<Command, { type: 'disband-squad' }>
export const disbandSquad: CommandHandler<Disband> = {
  validate(state, cmd) {
    const sq = findSquad(factionOf(state, cmd.faction), cmd.squadId)
    if (!sq) return `unknown squad "${cmd.squadId}"`
    return sq.voyage ? 'the squad is at sea' : null
  },
  apply(state, cmd) {
    return removeSquad(state, cmd.faction, cmd.squadId, false)
  },
}

export function removeSquad(state: GameState, faction: FactionId, squadId: string, defeated: boolean): GameState {
  const s = patchFaction(state, faction, f => ({ ...f, squads: f.squads.filter(x => x.id !== squadId) }))
  return { ...s, log: [...s.log, { turn: s.turn, type: 'squad-disbanded', faction, squadId, defeated }] }
}

/** Common checks before a squad moves or attacks this month. */
export function squadReady(state: GameState, f: Faction, squadId: string): string | null {
  const sq = findSquad(f, squadId)
  if (!sq) return `unknown squad "${squadId}"`
  if (sq.voyage) return 'the squad is at sea'
  if (sq.movedTurn === state.turn) return 'the squad already acted this month'
  return null
}

type MoveSquad = Extract<Command, { type: 'move-squad' }>
export const moveSquad: CommandHandler<MoveSquad> = {
  validate(state, cmd, content) {
    const f = factionOf(state, cmd.faction)
    const ready = squadReady(state, f, cmd.squadId)
    if (ready) return ready
    const sq = findSquad(f, cmd.squadId)!
    const land = adjacentNodes(sq.nodeId, content).includes(cmd.to)
    const sea = seaNeighbours(sq.nodeId, content).includes(cmd.to)
    if (!land && !sea) return `"${cmd.to}" is not adjacent to the squad`
    if (ownerOf(state, cmd.to) !== cmd.faction) return 'squads move only inside own territory (use invade)'
    if (state.rebellions.some(r => r.nodeId === cmd.to)) return 'the node is occupied by enemies (use invade)'
    return null
  },
  apply(state, cmd, content) {
    const sq = findSquad(factionOf(state, cmd.faction), cmd.squadId)!
    if (adjacentNodes(sq.nodeId, content).includes(cmd.to)) {
      const s = patchSquad(state, cmd.faction, sq.id, x => ({ ...x, nodeId: cmd.to, movedTurn: state.turn }))
      return { ...s, log: [...s.log, { turn: s.turn, type: 'squad-moved', faction: cmd.faction, squadId: sq.id, from: sq.nodeId, to: cmd.to }] }
    }
    return sail(state, cmd.faction, sq.id, cmd.to, null, content)
  },
}

/**
 * Starts a voyage. It lands at the end of month `arriveTurn` = now + travel − 1 (Hoenn with a
 * one-month voyage lands at the end of this month). `orders` = invasion orders for an enemy port.
 */
export function sail(state: GameState, faction: FactionId, squadId: string, to: NodeId, orders: Pick<NonNullable<Squad['voyage']>, 'tactic' | 'units'> | null, content: ContentPack): GameState {
  const sq = findSquad(factionOf(state, faction), squadId)!
  const arriveTurn = state.turn + seaTravelTurns(faction, content) - 1
  const voyage = { to, arriveTurn, tactic: orders?.tactic ?? 'aggressive', units: orders?.units ?? [] }
  const s = patchSquad(state, faction, squadId, x => ({ ...x, movedTurn: state.turn, voyage }))
  return { ...s, log: [...s.log, { turn: s.turn, type: 'squad-sailed', faction, squadId, from: sq.nodeId, to, arriveTurn }] }
}

/**
 * SPEC-delta-playtest1 R4: a gym or special boss is challenged by a squad standing on its node —
 * once a month per squad, and each gym / boss once a month per faction (`key`); the team is up to
 * six of that squad's members.
 */
export function squadChallengeProblem(state: GameState, faction: string, squadId: string, nodeId: string | null, key: string, units: readonly DeployOrder[] | null): string | null {
  const f = state.factions.find(x => x.id === faction)!
  const sq = f.squads.find(q => q.id === squadId)
  if (!sq) return `unknown squad "${squadId}"`
  if (sq.voyage) return 'the squad is at sea'
  if (nodeId !== null && sq.nodeId !== nodeId) return 'a squad must stand on that node'
  if (sq.challengedTurn === state.turn) return 'the squad already challenged this month'
  if (f.league.tries[key] === state.turn) return 'already challenged there this month'
  const outside = units?.find(u => !sq.pokemonIds.includes(u.pokemonId))
  if (outside) return `pokemon "${outside.pokemonId}" is not in the squad`
  return null
}

/** Records a squad challenge (squad and per-faction key, R4). */
export function markChallenge(state: GameState, faction: string, squadId: string, key: string): GameState {
  return patchFaction(state, faction, f => ({
    ...f,
    squads: f.squads.map(q => (q.id === squadId ? { ...q, challengedTurn: state.turn } : q)),
    league: { ...f.league, tries: { ...f.league.tries, [key]: state.turn } },
  }))
}

/**
 * SPEC-delta-playtest4 E1: after a gym or special boss battle, the squad members who did not fight
 * get `benchExpShare` of the average exp the fighters gained (all multipliers already in it).
 */
export function shareBenchExp(before: GameState, after: GameState, faction: FactionId, squadId: string, fought: readonly string[], content: ContentPack): GameState {
  const share = content.balance.league.benchExpShare
  const f0 = before.factions.find(f => f.id === faction)!
  const f1 = after.factions.find(f => f.id === faction)!
  const gains = fought.map(id => (f1.pokemon.find(p => p.id === id)?.exp ?? 0) - (f0.pokemon.find(p => p.id === id)?.exp ?? 0)).filter(g => g > 0)
  if (!gains.length || share <= 0) return after
  const amount = Math.floor((gains.reduce((a, b) => a + b, 0) / fought.length) * share)
  const bench = (f0.squads.find(q => q.id === squadId)?.pokemonIds ?? []).filter(id => !fought.includes(id))
  return bench.reduce((s, id) => gainExp(s, faction, id, amount, content, true, true), after)
}
