/** Assembles system hooks (monthly pipeline) and command handlers. UI, AI and sim use these entry points. */
import { checkMilestones, chooseReward } from './trainers/rewards.ts'
import { topLevel } from './conquest/invade.ts'
import type { ContentPack } from '../content/load.ts'
import { applyCommand, CORE_HANDLERS, validateCommand, type CommandHandlers } from '../core/commands.ts'
import { createGame, type NewGameOptions } from '../core/create-game.ts'
import { advanceTurn, type TurnHooks } from '../core/turn.ts'
import type { Command, GameState } from '../core/types.ts'
import { mockBattle } from './battle/mock.ts'
import { invade, landVoyages } from './conquest/invade.ts'
import { disbandSquad, formSquad, moveSquad, setSquad } from './conquest/squads.ts'
import { checkVictory } from './conquest/victory.ts'
import { advanceQuests, challengeBoss, initialQuest } from './trainers/quests.ts'
import { checkRebels } from './unrest/rebels.ts'
import { updateStability } from './unrest/stability.ts'
import { checkUprisings } from './unrest/uprising.ts'
import { challengeGym, challengeLeague } from './league/challenge.ts'
import { buildingYield, upgradeBuilding } from './economy/buildings.ts'
import { collectIncome, payUpkeep } from './economy/income.ts'
import { attemptCapture, generateEncounters, pruneEncounters, setWanted, skipEncounter, upgradeNode } from './roster/capture.ts'
import { evolvePokemon, useRareCandy } from './roster/evolution.ts'
import { releasePokemon } from './roster/pokemon.ts'
import { monthlyRecovery } from './roster/recovery.ts'
import { specialEvolutions } from './roster/special-evolution.ts'
import { setTraining, slotTraining } from './roster/training.ts'
import { grantStarters } from './roster/starters.ts'

export const SYSTEM_HOOKS: TurnHooks = {
  // Phase 15 T1: Chosen One stages are judged as the month starts (before its income).
  income: [(s, c) => checkMilestones(s, c, topLevel), (s, c) => collectIncome(s, c, buildingYield), payUpkeep],
  // Encounters for the month that starts after this one.
  events: [(s, c) => generateEncounters(s, c, s.turn + 1)],
  // Voyages land (sea invasions), then training slots (playtest-2 T), special-condition evolutions, monthly recovery.
  'movement-battle': [landVoyages, slotTraining, specialEvolutions, monthlyRecovery],
  // Stability, then rebels (phase 5A); encounters on nodes that closed this month go (Codex #4-1).
  'stability-tension': [updateStability, checkRebels, checkUprisings, pruneEncounters],
  // Quests (phase 5C), then capitals, conquest and the final score (phase 4C).
  'quests-victory': [advanceQuests, checkVictory],
}

export const COMMAND_HANDLERS: CommandHandlers = {
  ...CORE_HANDLERS,
  'upgrade-building': upgradeBuilding,
  'release-pokemon': releasePokemon,
  'attempt-capture': attemptCapture,
  'skip-encounter': skipEncounter,
  'set-wanted': setWanted,
  'set-training': setTraining,
  evolve: evolvePokemon,
  'use-rare-candy': useRareCandy,
  'mock-battle': mockBattle,
  'upgrade-node': upgradeNode,
  'challenge-gym': challengeGym,
  'challenge-league': challengeLeague,
  'form-squad': formSquad,
  'set-squad': setSquad,
  'disband-squad': disbandSquad,
  'move-squad': moveSquad,
  invade,
  'challenge-boss': challengeBoss,
  'choose-reward': chooseReward,
}

/** Full new game: core state + starting pokemon. UI and sim use this; throws GameSetupError on bad options. */
export function newGame(opts: NewGameOptions, content: ContentPack): GameState {
  const created = createGame(opts, content)
  const withQuests = { ...created, factions: created.factions.map(f => ({ ...f, quest: initialQuest(f.trainerId, content) })) }
  return generateEncounters(defaultSquads(grantStarters(withQuests, opts, content)), content, 0)
}

/** SPEC-delta-playtest1 R4: every faction starts with one squad (its starter) at its start node — the old main party. */
function defaultSquads(state: GameState): GameState {
  return {
    ...state,
    factions: state.factions.map(f => (f.squads.length || !f.pokemon.length ? f : {
      ...f,
      squads: [{ id: `sq-${f.id}-${f.nextSquadId}`, nodeId: f.homeNodeId, pokemonIds: f.pokemon.slice(0, 1).map(p => p.id), movedTurn: null, challengedTurn: null, voyage: null }],
      nextSquadId: f.nextSquadId + 1,
    })),
  }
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
