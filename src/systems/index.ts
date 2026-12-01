/** Assembles system hooks (monthly pipeline) and command handlers. UI, AI and sim use these entry points. */
import type { ContentPack } from '../content/load.ts'
import { applyCommand, CORE_HANDLERS, validateCommand, type CommandHandlers } from '../core/commands.ts'
import { advanceTurn, type TurnHooks } from '../core/turn.ts'
import type { Command, GameState } from '../core/types.ts'
import { buildingYield, upgradeBuilding } from './economy/buildings.ts'
import { collectIncome, payUpkeep } from './economy/income.ts'

export const SYSTEM_HOOKS: TurnHooks = {
  income: [(s, c) => collectIncome(s, c, buildingYield), payUpkeep],
}

export const COMMAND_HANDLERS: CommandHandlers = {
  ...CORE_HANDLERS,
  'upgrade-building': upgradeBuilding,
}

/** Ends the month with every system active. */
export function advanceMonth(state: GameState, content: ContentPack): GameState {
  return advanceTurn(state, content, SYSTEM_HOOKS)
}

export function issueCommand(state: GameState, cmd: Command, content: ContentPack): GameState {
  return applyCommand(state, cmd, content, COMMAND_HANDLERS)
}

/** Why a command would be rejected right now (null = allowed). For UI button states. */
export function commandBlocker(state: GameState, cmd: Command, content: ContentPack): string | null {
  return validateCommand(state, cmd, content, COMMAND_HANDLERS)
}
