/**
 * AI factions (module `ai`). Placeholder policy until phase 6: AI factions issue
 * the same Commands as the player through issueCommand.
 *  - captures: try every open encounter while pokeballs and roster room last, else skip.
 *  - buildings: at most one upgrade per month, first allowed in BUILD_PRIORITY.
 */
import type { ContentPack } from '../content/load.ts'
import type { FactionId, GameState } from '../core/types.ts'
import { commandBlocker, issueCommand } from '../systems/index.ts'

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

/** Runs every AI faction's decisions for the current month (call before advanceMonth). */
export function playAiTurn(state: GameState, content: ContentPack): GameState {
  let s = state
  for (const f of state.factions) {
    if (f.controller !== 'ai') continue
    s = resolveEncounters(s, content, f.id)
    s = upgradeOneBuilding(s, content, f.id)
  }
  return s
}
