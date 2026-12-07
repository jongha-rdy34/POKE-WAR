/** UI state: which screen, plus the current GameState. The UI only issues core calls/commands. */
import { contentFor } from '../content/restrict.ts'
import { replaySituation, situationFor, type Situation } from './audio-tracks.ts'
import { useReducer } from 'react'
import { playAiTurn } from '../ai/index.ts'
import type { ContentPack } from '../content/load.ts'
import type { NewGameOptions } from '../core/create-game.ts'
import type { BattleKind, BattleReplay, BattleTactic, Command, DeployOrder, GameState, LeagueOpponent } from '../core/types.ts'
import { replayCheck } from '../systems/battle/replay.ts'
import { mockBattleWithLog } from '../systems/battle/mock.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import { invadeWithLog } from '../systems/conquest/invade.ts'
import { challengeBossWithLogs } from '../systems/trainers/quests.ts'
import { challengeGymWithLogs, challengeLeagueWithLogs } from '../systems/league/challenge.ts'
import { advanceMonth, commandBlocker, issueCommand, newGame } from '../systems/index.ts'

/** What the pre-battle screen is preparing. */
export type BattlePurpose = { kind: 'mock' } | { kind: 'gym'; gymId: string; squadId: string } | { kind: 'league'; opponent: LeagueOpponent; squadId: string } | { kind: 'invasion'; squadId: string; target: string } | { kind: 'boss'; bossId: string; squadId: string }

export const purposeKind = (p: BattlePurpose): BattleKind => (p.kind === 'mock' ? 'mock' : p.kind === 'invasion' ? 'war' : 'league')

/** Last battle(s) stay in UI state only (never in the save; SPEC-battle §11). A league run has several. */
export interface LastBattle {
  purpose: BattlePurpose
  logs: BattleLog[]
  before: GameState
  /** playtest-7 C6: a replay from the story screen — after it, back to the map (no result screen). */
  replay?: true
  /** Codex #10 I2: the re-run differs from the battle as it was fought. */
  replayDiffers?: boolean
  /** playtest-8 S1: what the music follows (league, opponent region, wild, legends). */
  situation?: Situation
}

export type UiState =
  | { screen: 'new-game' }
  /** `notice`: a one-off message on the map (e.g. a replay that cannot be shown). */
  | { screen: 'map'; game: GameState; notice?: string }
  | { screen: 'pre-battle'; game: GameState; purpose: BattlePurpose; error?: string }
  | { screen: 'battle'; game: GameState; battle: LastBattle; index: number }
  | { screen: 'battle-result'; game: GameState; battle: LastBattle }

export type UiAction =
  | { type: 'start'; options: NewGameOptions }
  /** Continue a saved or imported game (already validated by persistence/readSave). */
  | { type: 'load'; game: GameState }
  | { type: 'next-month' }
  | { type: 'command'; command: Command }
  | { type: 'open-pre-battle'; purpose?: BattlePurpose }
  | { type: 'start-battle'; units: DeployOrder[]; tactic: BattleTactic }
  | { type: 'battle-finished' }
  /** playtest-7 C6: fight a kept battle again (same setup and RNG → the same battle); the game does not change. */
  | { type: 'replay'; replay: BattleReplay; nodeId?: string }
  | { type: 'back-to-map' }
  | { type: 'dismiss-notice' }
  | { type: 'quit' }

function playerFaction(game: GameState): string {
  return game.factions.find(f => f.controller === 'player')!.id
}

function commandFor(purpose: BattlePurpose, faction: string, units: DeployOrder[], tactic: BattleTactic): Command {
  switch (purpose.kind) {
    case 'mock': return { type: 'mock-battle', faction, tactic, units }
    case 'gym': return { type: 'challenge-gym', faction, gymId: purpose.gymId, squadId: purpose.squadId, tactic, units }
    case 'league': return { type: 'challenge-league', faction, opponent: purpose.opponent, squadId: purpose.squadId, tactic, units }
    case 'invasion': return { type: 'invade', faction, squadId: purpose.squadId, target: purpose.target, tactic, units }
    case 'boss': return { type: 'challenge-boss', faction, bossId: purpose.bossId, squadId: purpose.squadId, tactic, units }
  }
}

function run(game: GameState, cmd: Command, content: ContentPack): { state: GameState; logs: BattleLog[] } {
  switch (cmd.type) {
    case 'mock-battle': {
      const r = mockBattleWithLog(game, cmd, content)
      return { state: r.state, logs: [r.log] }
    }
    case 'challenge-gym': return challengeGymWithLogs(game, cmd, content)
    case 'challenge-league': return challengeLeagueWithLogs(game, cmd, content)
    case 'invade': {
      // Sea invasions set sail now and fight when they land (no replay).
      const r = invadeWithLog(game, cmd, content)
      return { state: r.state, logs: r.log ? [r.log] : [] }
    }
    case 'challenge-boss': return challengeBossWithLogs(game, cmd, content)
    default: throw new Error(`not a battle command: ${cmd.type}`)
  }
}

export function uiReducer(fullContent: ContentPack) {
  return (state: UiState, action: UiAction): UiState => {
    // Phase 14 N8: a game plays with its own regions (a pre-Sinnoh save keeps three).
    const content = state.screen === 'new-game' ? fullContent : contentFor(fullContent, state.game)
    switch (action.type) {
      case 'start':
        return { screen: 'map', game: newGame(action.options, content) }
      case 'load':
        return { screen: 'map', game: action.game }
      case 'next-month':
        return state.screen === 'map' ? { ...state, game: advanceMonth(playAiTurn(state.game, content), content) } : state
      case 'command':
        return state.screen === 'map' ? { ...state, game: issueCommand(state.game, action.command, content) } : state
      case 'open-pre-battle':
        return state.screen === 'map' ? { screen: 'pre-battle', game: state.game, purpose: action.purpose ?? { kind: 'mock' } } : state
      case 'start-battle': {
        if (state.screen !== 'pre-battle') return state
        const cmd = commandFor(state.purpose, playerFaction(state.game), action.units, action.tactic)
        const blocker = commandBlocker(state.game, cmd, content)
        if (blocker) return { ...state, error: blocker }
        const r = run(state.game, cmd, content)
        const battle: LastBattle = { purpose: state.purpose, logs: r.logs, before: state.game, situation: situationFor(state.purpose, state.game, content, r.logs) }
        // Auto-cleared gyms and sea voyages have no battle to replay.
        return r.logs.length === 0 ? { screen: 'battle-result', game: r.state, battle } : { screen: 'battle', game: r.state, battle, index: 0 }
      }
      case 'replay': {
        if (state.screen !== 'map') return state
        // Codex #10 I1: a replay the engine refuses gives a notice, never an exception.
        const check = replayCheck(action.replay, content)
        if (!check.ok) return { screen: 'map', game: state.game, notice: '이 전투는 다시 볼 수 없습니다(기록이 손상됨).' }
        return { screen: 'battle', game: state.game, battle: { purpose: { kind: 'mock' }, logs: [check.log], before: state.game, replay: true, replayDiffers: check.same === false, situation: replaySituation(action.replay, action.nodeId ?? null, state.game, check.log, content) }, index: 0 }
      }
      case 'battle-finished':
        if (state.screen !== 'battle') return state
        if (state.index + 1 < state.battle.logs.length) return { ...state, index: state.index + 1 }
        return state.battle.replay ? { screen: 'map', game: state.game } : { screen: 'battle-result', game: state.game, battle: state.battle }
      case 'dismiss-notice':
        return state.screen === 'map' ? { screen: 'map', game: state.game } : state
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
