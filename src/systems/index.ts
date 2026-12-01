/** Assembles the system hooks into the monthly pipeline (SPEC order). */
import type { ContentPack } from '../content/load.ts'
import { advanceTurn, type TurnHooks } from '../core/turn.ts'
import type { GameState } from '../core/types.ts'
import { collectIncome, payUpkeep } from './economy/income.ts'

export const SYSTEM_HOOKS: TurnHooks = {
  income: [(s, c) => collectIncome(s, c), payUpkeep],
}

/** Ends the month with every system active. UI and sim call this. */
export function advanceMonth(state: GameState, content: ContentPack): GameState {
  return advanceTurn(state, content, SYSTEM_HOOKS)
}
