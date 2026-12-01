/** UI state: which screen, plus the current GameState. The UI only issues core calls/commands. */
import { useReducer } from 'react'
import { playAiTurn } from '../ai/index.ts'
import type { ContentPack } from '../content/load.ts'
import type { NewGameOptions } from '../core/create-game.ts'
import type { BattleTactic, Command, DeployOrder, GameState } from '../core/types.ts'
import { mockBattleWithLog } from '../systems/battle/mock.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import { advanceMonth, commandBlocker, issueCommand, newGame } from '../systems/index.ts'

/** The last battle stays in UI state only (never in the save; SPEC-battle §11). */
export interface LastBattle {
  log: BattleLog
  before: GameState
}

export type UiState =
  | { screen: 'new-game' }
  | { screen: 'map'; game: GameState }
  | { screen: 'pre-battle'; game: GameState; error?: string }
  | { screen: 'battle'; game: GameState; battle: LastBattle }
  | { screen: 'battle-result'; game: GameState; battle: LastBattle }

export type UiAction =
  | { type: 'start'; options: NewGameOptions }
  | { type: 'next-month' }
  | { type: 'command'; command: Command }
  | { type: 'open-pre-battle' }
  | { type: 'start-mock-battle'; units: DeployOrder[]; tactic: BattleTactic }
  | { type: 'battle-finished' }
  | { type: 'back-to-map' }
  | { type: 'quit' }

function playerFaction(game: GameState): string {
  return game.factions.find(f => f.controller === 'player')!.id
}

export function uiReducer(content: ContentPack) {
  return (state: UiState, action: UiAction): UiState => {
    switch (action.type) {
      case 'start':
        return { screen: 'map', game: newGame(action.options, content) }
      case 'next-month':
        return state.screen === 'map' ? { ...state, game: advanceMonth(playAiTurn(state.game, content), content) } : state
      case 'command':
        return state.screen === 'map' ? { ...state, game: issueCommand(state.game, action.command, content) } : state
      case 'open-pre-battle':
        return state.screen === 'map' ? { screen: 'pre-battle', game: state.game } : state
      case 'start-mock-battle': {
        if (state.screen !== 'pre-battle') return state
        const cmd = { type: 'mock-battle' as const, faction: playerFaction(state.game), tactic: action.tactic, units: action.units }
        const blocker = commandBlocker(state.game, cmd, content)
        if (blocker) return { ...state, error: blocker }
        const { state: game, log } = mockBattleWithLog(state.game, cmd, content)
        return { screen: 'battle', game, battle: { log, before: state.game } }
      }
      case 'battle-finished':
        return state.screen === 'battle' ? { screen: 'battle-result', game: state.game, battle: state.battle } : state
      case 'back-to-map':
        return state.screen === 'new-game' ? state : { screen: 'map', game: state.game }
      case 'quit':
        return { screen: 'new-game' }
    }
  }
}

export function useUiStore(content: ContentPack) {
  return useReducer(uiReducer(content), { screen: 'new-game' })
}
