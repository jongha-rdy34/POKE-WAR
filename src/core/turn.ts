import type { ContentPack } from '../content/load.ts'
import type { Balance } from '../content/schema.ts'
import type { GameState, TurnPhase } from './types.ts'

/** End-of-month order (SPEC: 명령 → 턴 파이프라인). */
export const TURN_PHASES: readonly TurnPhase[] = ['income', 'events', 'movement-battle', 'stability-tension', 'quests-victory']

export type TurnHook = (state: GameState, content: ContentPack) => GameState

/** System hooks per phase. Empty in phase 1; systems register here as they land. */
const HOOKS: Record<TurnPhase, readonly TurnHook[]> = {
  income: [],
  events: [],
  'movement-battle': [],
  'stability-tension': [],
  'quests-victory': [],
}

export function advanceTurn(state: GameState, content: ContentPack): GameState {
  if (state.status === 'ended') return state
  let s = state
  for (const phase of TURN_PHASES) {
    for (const hook of HOOKS[phase]) s = hook(s, content)
  }
  const ended = { turn: s.turn, type: 'turn-ended' } as const
  const turn = s.turn + 1
  const limit = lengthInTurns(s)
  if (limit !== null && turn >= limit) {
    return { ...s, turn, status: 'ended', log: [...s.log, ended, { turn, type: 'game-ended', reason: 'length-reached' }] }
  }
  return { ...s, turn, log: [...s.log, ended] }
}

function lengthInTurns(state: GameState): number | null {
  return state.length === 'unlimited' ? null : state.length
}

/** 1-based year and month for the current turn. */
export function calendar(state: GameState, balance: Balance): { year: number; month: number } {
  const perYear = balance.game.monthsPerYear
  return { year: Math.floor(state.turn / perYear) + 1, month: (state.turn % perYear) + 1 }
}
