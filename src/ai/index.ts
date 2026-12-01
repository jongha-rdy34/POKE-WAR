/**
 * AI factions (module `ai`). Placeholder policy until phase 6: AI factions issue
 * the same Commands as the player through issueCommand.
 *  - captures: try every open encounter while pokeballs and roster room last, else skip.
 *  - buildings: at most one upgrade per month, first allowed in BUILD_PRIORITY.
 */
import type { ContentPack } from '../content/load.ts'
import type { BattleRole, FactionId, GameState } from '../core/types.ts'
import { battleMove, movesForSpecies } from '../content/moves.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'
import { canBattle } from '../systems/roster/recovery.ts'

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

export interface AiOptions {
  /** Sim only: mock battles per AI faction per month (stand-in for wars/league until phase 4). */
  mockBattles?: number
  /** Sim only: opponent level for those mock battles, from the month (turn) and the team's average level. */
  mockEnemyLevel?: (turn: number, teamLevel: number) => number
}

/** Best 10 battle-ready pokemon; long-range ones go to the rear. */
function mockBattleOrder(state: GameState, content: ContentPack, faction: FactionId, enemyLevel?: (turn: number, teamLevel: number) => number) {
  const f = state.factions.find(x => x.id === faction)!
  const g = content.balance.battle.grids.mock!
  const ready = f.pokemon.filter(p => canBattle(p, state.turn)).sort((a, b) => b.level - a.level || a.id.localeCompare(b.id)).slice(0, g.maxUnits)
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
    if (f.controller !== 'ai') continue
    s = resolveEncounters(s, content, f.id)
    s = upgradeOneBuilding(s, content, f.id)
    for (let i = 0; i < (opts.mockBattles ?? 0); i++) {
      const cmd = mockBattleOrder(s, content, f.id, opts.mockEnemyLevel)
      if (commandBlocker(s, cmd, content) === null) s = issueCommand(s, cmd, content)
    }
  }
  return s
}
