import type { ContentPack } from '../content/load.ts'
import type { Command, GameState } from './types.ts'

/** Returns a rejection reason, or null if the command is valid in this state. */
export function validateCommand(state: GameState, cmd: Command, _content: ContentPack): string | null {
  if (state.status !== 'playing') return 'game has ended'
  if (!state.factions.some(f => f.id === cmd.faction)) return `unknown faction "${cmd.faction}"`
  switch (cmd.type) {
    case 'pass':
      return null
    default:
      return `unknown command type "${(cmd as { type: unknown }).type}"`
  }
}

/**
 * The only entry point for UI/AI state changes. Invalid commands leave the
 * state untouched except for a `command-rejected` log entry.
 */
export function applyCommand(state: GameState, cmd: Command, content: ContentPack): GameState {
  const reason = validateCommand(state, cmd, content)
  if (reason) return { ...state, log: [...state.log, { turn: state.turn, type: 'command-rejected', command: cmd, reason }] }
  switch (cmd.type) {
    case 'pass':
      return { ...state, log: [...state.log, { turn: state.turn, type: 'command-accepted', command: cmd }] }
  }
}
