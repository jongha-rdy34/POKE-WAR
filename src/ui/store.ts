/** UI state: which screen, plus the current GameState. The UI only issues core calls/commands. */
import { useReducer } from 'react'
import type { ContentPack } from '../content/load.ts'
import type { NewGameOptions } from '../core/create-game.ts'
import type { Command, GameState } from '../core/types.ts'
import { playAiTurn } from '../ai/index.ts'
import { advanceMonth, issueCommand, newGame } from '../systems/index.ts'

export type UiState = { screen: 'new-game' } | { screen: 'map'; game: GameState }

export type UiAction =
  | { type: 'start'; options: NewGameOptions }
  | { type: 'next-month' }
  | { type: 'command'; command: Command }
  | { type: 'quit' }

export function uiReducer(content: ContentPack) {
  return (state: UiState, action: UiAction): UiState => {
    switch (action.type) {
      case 'start':
        return { screen: 'map', game: newGame(action.options, content) }
      case 'next-month':
        return state.screen === 'map' ? { ...state, game: advanceMonth(playAiTurn(state.game, content), content) } : state
      case 'command':
        return state.screen === 'map' ? { ...state, game: issueCommand(state.game, action.command, content) } : state
      case 'quit':
        return { screen: 'new-game' }
    }
  }
}

export function useUiStore(content: ContentPack) {
  return useReducer(uiReducer(content), { screen: 'new-game' })
}
