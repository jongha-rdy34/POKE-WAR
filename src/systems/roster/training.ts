/**
 * roster: training slots (SPEC-delta-playtest2 T, SPEC-delta-playtest3 D3). Slots = training-ground
 * level × slotsPerLevel (at most maxSlots; none without the building). A pokemon in a slot stays out
 * of squads and battles, and each month end:
 *  - below the main team's average level (top `teamSize` others): catches up — the exp still missing
 *    to that average ÷ the turns left of `catchUpTurns[ground level]` since it was assigned, so it
 *    arrives in that many turns (Lv1 ≈ 10, Lv5 = 3);
 *  - at or above it: grows slowly, effect × (exp needed for its next level) × the game-length rate.
 * Pokemon outside the slots do not train on their own.
 */
import type { ContentPack } from '../../content/load.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, Faction, GameState } from '../../core/types.ts'
import { buildingEffect } from '../economy/buildings.ts'
import { expRate } from '../battle/apply.ts'
import { gainExp } from './evolution.ts'
import { expForLevel, MAX_LEVEL } from './exp.ts'

export function trainingSlots(f: Faction, content: ContentPack): number {
  const T = content.balance.roster.training
  return Math.min(T.maxSlots, (f.buildings['training-ground'] ?? 0) * T.slotsPerLevel)
}

export const inTraining = (f: Faction, pokemonId: string): boolean => f.training.includes(pokemonId)

/** The faction with exactly `ids` in training; pokemon kept keep their start turn, new ones start `turn`. */
export function withTraining(f: Faction, ids: readonly string[], turn: number): Pick<Faction, 'training' | 'trainingSince'> {
  return { training: [...ids], trainingSince: Object.fromEntries(ids.map(id => [id, f.trainingSince[id] ?? turn])) }
}

/** Average level of the main team: the `teamSize` highest-level pokemon other than `except`. */
export function teamAverage(f: Faction, content: ContentPack, except?: string): number {
  const top = f.pokemon.filter(p => p.id !== except).map(p => p.level).sort((a, b) => b - a).slice(0, content.balance.roster.training.teamSize)
  return top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0
}

type SetTraining = Extract<Command, { type: 'set-training' }>

export function trainingProblem(state: GameState, faction: string, ids: readonly string[], content: ContentPack): string | null {
  const f = state.factions.find(x => x.id === faction)!
  const slots = trainingSlots(f, content)
  if (ids.length > slots) return slots === 0 ? 'needs a training ground' : `at most ${slots} pokemon in training`
  if (new Set(ids).size !== ids.length) return 'a pokemon is listed twice'
  for (const id of ids) {
    const p = f.pokemon.find(x => x.id === id)
    if (!p) return `unknown pokemon "${id}"`
    // Already fought this month: it cannot also train this month (no battle and training in one month).
    if (!inTraining(f, id) && p.lastBattleTurn === state.turn) return `pokemon "${id}" fought this month`
    if (f.squads.some(q => q.voyage && q.pokemonIds.includes(id))) return `pokemon "${id}" is at sea`
  }
  return null
}

export const setTraining: CommandHandler<SetTraining> = {
  validate: (state, cmd, content) => trainingProblem(state, cmd.faction, cmd.pokemonIds, content),
  apply: (state, cmd) => ({
    ...state,
    factions: state.factions.map(f => (f.id !== cmd.faction ? f : {
      ...f,
      ...withTraining(f, cmd.pokemonIds, state.turn),
      // Trainees leave their squads; a squad left empty is dissolved (as when its last pokemon is released).
      squads: f.squads.map(q => ({ ...q, pokemonIds: q.pokemonIds.filter(id => !cmd.pokemonIds.includes(id)) })).filter(q => q.pokemonIds.length > 0),
    })),
  }),
}

/** Exp a trainee gains at this month end (before the faction's exp multipliers). */
export function trainingGain(state: GameState, f: Faction, pokemonId: string, content: ContentPack): number {
  const p = f.pokemon.find(x => x.id === pokemonId)
  const ground = f.buildings['training-ground'] ?? 0
  if (!p || p.level >= MAX_LEVEL || ground <= 0) return 0
  const T = content.balance.roster.training
  const growth = content.species[p.species]!.growthRate
  const target = Math.min(MAX_LEVEL, Math.floor(teamAverage(f, content, p.id)))
  if (p.level < target) {
    const turns = T.catchUpTurns[Math.min(ground, T.catchUpTurns.length) - 1]!
    const elapsed = Math.max(0, state.turn - (f.trainingSince[p.id] ?? state.turn))
    return Math.ceil((expForLevel(growth, target) - p.exp) / Math.max(1, turns - elapsed))
  }
  const fraction = buildingEffect(f, 'training-ground', content)
  return Math.round(fraction * (expForLevel(growth, p.level + 1) - expForLevel(growth, p.level)) * expRate(state.length, content))
}

/** Month end: every pokemon in a training slot gains its catch-up or slow-growth exp (raw: no region bonus). */
export function slotTraining(state: GameState, content: ContentPack): GameState {
  let s = state
  for (const f0 of state.factions) {
    for (const id of f0.training) {
      const f = s.factions.find(x => x.id === f0.id)!
      s = gainExp(s, f.id, id, trainingGain(s, f, id, content), content, true)
    }
  }
  return s
}
