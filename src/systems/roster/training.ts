/**
 * roster: training slots (SPEC-delta-playtest2 T). Slots = training-ground level × slotsPerLevel
 * (at most maxSlots; none without the building). Each month every pokemon in a slot gains
 * effect × (exp needed for its next level); in exchange it stays out of squads and battles.
 * Pokemon outside the slots no longer train on their own.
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
      training: [...cmd.pokemonIds],
      // Trainees leave their squads; a squad left empty is dissolved (as when its last pokemon is released).
      squads: f.squads.map(q => ({ ...q, pokemonIds: q.pokemonIds.filter(id => !cmd.pokemonIds.includes(id)) })).filter(q => q.pokemonIds.length > 0),
    })),
  }),
}

/** Month end: every pokemon in a training slot gains its share of the next level. */
export function slotTraining(state: GameState, content: ContentPack): GameState {
  let s = state
  const rate = expRate(state.length, content)
  for (const f of state.factions) {
    const fraction = buildingEffect(f, 'training-ground', content)
    if (fraction <= 0) continue
    for (const id of f.training) {
      const p = f.pokemon.find(x => x.id === id)
      if (!p || p.level >= MAX_LEVEL) continue
      const growth = content.species[p.species]!.growthRate
      const gain = Math.round(fraction * (expForLevel(growth, p.level + 1) - expForLevel(growth, p.level)) * rate)
      s = gainExp(s, f.id, p.id, gain, content)
    }
  }
  return s
}
