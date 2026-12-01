/**
 * AI factions (module `ai`). Placeholder policy until phase 6: AI factions issue
 * the same Commands as the player through issueCommand.
 *  - captures: try every open encounter while pokeballs and roster room last, else skip.
 *  - buildings: at most one upgrade per month, first allowed in BUILD_PRIORITY.
 *  - league: walk the army toward the nearest open gym, challenge it with the best 6,
 *    then challenge the elite four once all 8 badges are in (terminates: one try a month).
 *  - conquest (./conquest.ts): squads and invasions after the elite four.
 */
import type { ContentPack } from '../content/load.ts'
import type { BattleRole, FactionId, GameState } from '../core/types.ts'
import { battleMove, movesForSpecies } from '../content/moves.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'
import { canBattle } from '../systems/roster/recovery.ts'
import { defaultRole } from '../systems/battle/deploy.ts'

/** Locale-independent id order (review N12: localeCompare depends on ICU). */
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
import { adjacentNodes } from '../systems/league/army.ts'
import { playConquest } from './conquest.ts'

function resolveEncounters(state: GameState, content: ContentPack, faction: FactionId): GameState {
  let s = state
  for (const enc of state.encounters.filter(e => e.faction === faction)) {
    const attempt = { type: 'attempt-capture' as const, faction, encounterId: enc.id }
    s = commandBlocker(s, attempt, content) === null
      ? issueCommand(s, attempt, content)
      : issueCommand(s, { type: 'skip-encounter', faction, encounterId: enc.id }, content)
  }
  return s
}

const BUILD_PRIORITY = ['training-ground', 'pokemon-center', 'berry-farm', 'friendly-shop'] as const

function upgradeOneBuilding(state: GameState, content: ContentPack, faction: FactionId): GameState {
  for (const building of BUILD_PRIORITY) {
    const cmd = { type: 'upgrade-building' as const, faction, building }
    if (commandBlocker(state, cmd, content) === null) return issueCommand(state, cmd, content)
  }
  return state
}

/** Best 6 battle-ready pokemon for a league battle, default roles, front column first. */
function leagueOrder(state: GameState, content: ContentPack, faction: FactionId) {
  const f = state.factions.find(x => x.id === faction)!
  const g = content.balance.battle.grids.league!
  return f.pokemon
    .filter(p => canBattle(p, state.turn))
    .sort((a, b) => b.level - a.level || byId(a.id, b.id))
    .slice(0, g.maxUnits)
    .map((p, i) => ({ pokemonId: p.id, role: defaultRole(p.species, content), cell: { x: g.deployColumns - 1 - Math.floor(i / g.height), y: i % g.height } }))
}

/** Next step from `from` toward `goal` through own nodes (BFS), or null. */
function stepToward(state: GameState, content: ContentPack, faction: FactionId, from: string, goal: string): string | null {
  const prev = new Map<string, string>([[from, from]])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    if (cur === goal) break
    for (const n of adjacentNodes(cur, content)) {
      if (prev.has(n) || state.nodes.find(x => x.id === n)?.owner !== faction) continue
      prev.set(n, cur)
      queue.push(n)
    }
  }
  if (!prev.has(goal)) return null
  let node = goal
  while (prev.get(node) !== from) node = prev.get(node)!
  return node
}

function playLeague(state: GameState, content: ContentPack, faction: FactionId): GameState {
  const f = state.factions.find(x => x.id === faction)!
  const league = content.leagues[faction]
  if (!league || f.league.champion) return state
  const units = leagueOrder(state, content, faction)
  if (units.length === 0) return state
  const open = league.gyms.filter(g => !f.league.gymsBeaten.includes(g.id) && f.badges >= g.unlockBadges)
  if (open.length === 0) {
    const cmd = { type: 'challenge-league' as const, faction, tactic: 'aggressive' as const, units }
    return commandBlocker(state, cmd, content) === null ? issueCommand(state, cmd, content) : state
  }
  for (const g of open) {
    const cmd = { type: 'challenge-gym' as const, faction, gymId: g.id, tactic: 'aggressive' as const, units }
    if (commandBlocker(state, cmd, content) === null) return issueCommand(state, cmd, content)
  }
  // Walk toward the closest open gym.
  const target = open.map(g => g.nodeId).find(n => stepToward(state, content, faction, f.armyNodeId, n) !== null)
  const next = target ? stepToward(state, content, faction, f.armyNodeId, target) : null
  if (next) {
    const cmd = { type: 'move-army' as const, faction, to: next }
    if (commandBlocker(state, cmd, content) === null) return issueCommand(state, cmd, content)
  }
  return state
}

export interface AiOptions {
  /** Placeholder league play (default on). */
  league?: boolean
  /** Placeholder conquest play after the elite four (default on). */
  conquest?: boolean
  /** Sim only: mock battles per AI faction per month (stand-in for wars/league until phase 4). */
  mockBattles?: number
  /** Sim only: opponent level for those mock battles, from the month (turn) and the team's average level. */
  mockEnemyLevel?: (turn: number, teamLevel: number) => number
}

/** Best 10 battle-ready pokemon; long-range ones go to the rear. */
function mockBattleOrder(state: GameState, content: ContentPack, faction: FactionId, enemyLevel?: (turn: number, teamLevel: number) => number) {
  const f = state.factions.find(x => x.id === faction)!
  const g = content.balance.battle.grids.mock!
  const ready = f.pokemon.filter(p => canBattle(p, state.turn)).sort((a, b) => b.level - a.level || byId(a.id, b.id)).slice(0, g.maxUnits)
  const units = ready.map((p, i) => {
    const range = Math.max(0, ...movesForSpecies(content.species[p.species]!, content).map(id => battleMove(content.moves[id]!, content).range))
    const role: BattleRole = range >= 3 ? 'rear' : 'assault'
    return { pokemonId: p.id, role, cell: { x: g.deployColumns - 1 - Math.floor(i / g.height), y: i % g.height } }
  })
  const teamLevel = ready.length ? Math.round(ready.reduce((a, p) => a + p.level, 0) / ready.length) : 1
  const level = enemyLevel?.(state.turn, teamLevel)
  return { type: 'mock-battle' as const, faction, tactic: 'aggressive' as const, units, ...(level ? { enemyLevel: Math.max(1, Math.min(100, level)) } : {}) }
}

/** Runs every AI faction's decisions for the current month (call before advanceMonth). */
export function playAiTurn(state: GameState, content: ContentPack, opts: AiOptions = {}): GameState {
  let s = state
  for (const f of state.factions) {
    if (f.controller !== 'ai' || f.defeated || s.status !== 'playing') continue
    s = resolveEncounters(s, content, f.id)
    s = upgradeOneBuilding(s, content, f.id)
    if (opts.league ?? true) s = playLeague(s, content, f.id)
    if (opts.conquest ?? true) s = playConquest(s, content, f.id)
    for (let i = 0; i < (opts.mockBattles ?? 0); i++) {
      const cmd = mockBattleOrder(s, content, f.id, opts.mockEnemyLevel)
      if (commandBlocker(s, cmd, content) === null) s = issueCommand(s, cmd, content)
    }
  }
  return s
}
