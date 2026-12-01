import type { ContentPack } from '../content/load.ts'
import type { Command, GameState } from './types.ts'

export interface CommandHandler<C extends Command> {
  /** Returns a rejection reason, or null if the command can be applied. */
  validate(state: GameState, cmd: C, content: ContentPack): string | null
  apply(state: GameState, cmd: C, content: ContentPack): GameState
}

export type CommandHandlers = { [K in Command['type']]?: CommandHandler<Extract<Command, { type: K }>> }

export const CORE_HANDLERS: CommandHandlers = {
  pass: { validate: () => null, apply: s => s },
}

/** Checks shared by every command, then the handler's own validation. */
export function validateCommand(state: GameState, cmd: Command, content: ContentPack, handlers: CommandHandlers = CORE_HANDLERS): string | null {
  if (state.status !== 'playing') return 'game has ended'
  const faction = state.factions.find(f => f.id === cmd.faction)
  if (!faction) return `unknown faction "${cmd.faction}"`
  if (faction.defeated) return 'faction is defeated'
  const handler = handlers[cmd.type] as CommandHandler<Command> | undefined
  if (!handler) return `unknown command type "${(cmd as { type: unknown }).type}"`
  return handler.validate(state, cmd, content)
}

/**
 * The only entry point for UI/AI state changes. Invalid commands leave the
 * state untouched except for a `command-rejected` log entry.
 * Systems pass their handlers (src/systems/index.ts → issueCommand).
 */
export function applyCommand(state: GameState, cmd: Command, content: ContentPack, handlers: CommandHandlers = CORE_HANDLERS): GameState {
  const reason = validateCommand(state, cmd, content, handlers)
  if (reason) return { ...state, log: [...state.log, { turn: state.turn, type: 'command-rejected', command: cmd, reason }] }
  const accepted = { ...state, log: [...state.log, { turn: state.turn, type: 'command-accepted' as const, command: cmd }] }
  return (handlers[cmd.type] as CommandHandler<Command>).apply(accepted, cmd, content)
}
