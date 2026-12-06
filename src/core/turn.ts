import type { ContentPack } from '../content/load.ts'
import type { Balance } from '../content/schema.ts'
import type { GameState, TurnPhase } from './types.ts'

/** End-of-month order (SPEC: 명령 → 턴 파이프라인). */
export const TURN_PHASES: readonly TurnPhase[] = ['income', 'events', 'movement-battle', 'stability-tension', 'quests-victory']

export type TurnHook = (state: GameState, content: ContentPack) => GameState
export type TurnHooks = Partial<Record<TurnPhase, readonly TurnHook[]>>

/**
 * Ends the current month: runs the hooks of each phase in SPEC order, then
 * advances the calendar. Systems supply their hooks from outside (src/systems)
 * so sim-core does not depend on them; use `advanceMonth` for the full game.
 */
export function advanceTurn(state: GameState, content: ContentPack, hooks: TurnHooks = {}): GameState {
  if (state.status === 'ended') return state
  let s = state
  for (const phase of TURN_PHASES) {
    for (const hook of hooks[phase] ?? []) s = hook(s, content)
  }
  const ended = { turn: s.turn, type: 'turn-ended', top6: top6(s) } as const
  const turn = s.turn + 1
  // A hook decided the game (conquest, defeat, final score): keep its result.
  if (s.status === 'ended') return { ...s, turn, log: [...s.log, ended] }
  const limit = lengthInTurns(s)
  if (limit !== null && turn >= limit) {
    return { ...s, turn, status: 'ended', log: [...s.log, ended, { turn, type: 'game-ended', reason: 'length-reached' }] }
  }
  return { ...s, turn, log: [...s.log, ended] }
}

/** playtest-7 C6: top-6 average level per faction (one decimal), logged each month for the story graph. */
export function top6(state: GameState): Record<string, number> {
  return Object.fromEntries(state.factions.map(f => {
    const top = f.pokemon.map(p => p.level).sort((a, b) => b - a).slice(0, 6)
    return [f.id, top.length ? Math.round((top.reduce((a, b) => a + b, 0) / top.length) * 10) / 10 : 0]
  }))
}

function lengthInTurns(state: GameState): number | null {
  return state.length === 'unlimited' ? null : state.length
}

/** 1-based year and month for the current turn. */
export function calendar(state: GameState, balance: Balance): { year: number; month: number } {
  const perYear = balance.game.monthsPerYear
  return { year: Math.floor(state.turn / perYear) + 1, month: (state.turn % perYear) + 1 }
}
