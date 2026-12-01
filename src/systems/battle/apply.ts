/**
 * Applies a finished battle to the game state (SPEC-battle §10, T19):
 * persistent HP, fainted marker, exp (R1: catch-up only on victory, +maxLevelsPerBattle cap),
 * "fought this month" marker and world-tension counters.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Species } from '../../content/schema.ts'
import type { FactionId, GameState, PokemonInstance } from '../../core/types.ts'
import { gainExp } from '../roster/evolution.ts'
import { expForLevel, MAX_LEVEL } from '../roster/exp.ts'
import type { BattleKind, BattleLog, Side } from './types.ts'

export interface ExpContext {
  won: boolean
  fainted: boolean
  kind: BattleKind
}

/** Exp for one participant, region bonus included and capped at +maxLevelsPerBattle levels. */
export function battleExp(mon: PokemonInstance, species: Species, enemyLevel: number, ctx: ExpContext, regionBonus: number, content: ContentPack): number {
  const X = content.balance.battle.exp
  const curve = (l: number) => expForLevel(species.growthRate, l)
  if (mon.level >= MAX_LEVEL) return 0
  const base = X.base * (curve(mon.level + 1) - curve(mon.level))
  const catchUp = ctx.won ? X.catchUp * Math.max(0, curve(enemyLevel) - mon.exp) : 0
  const mult = (ctx.won ? 1 : X.lossMultiplier) * (X.kindMultiplier[ctx.kind] ?? 1) * (ctx.fainted ? X.faintMultiplier : 1)
  const raw = Math.round((base + catchUp) * mult * (1 + regionBonus))
  const cap = curve(Math.min(MAX_LEVEL, mon.level + X.maxLevelsPerBattle)) - mon.exp
  return Math.max(0, Math.min(raw, cap))
}

export function applyBattleResult(state: GameState, log: BattleLog, sides: Record<Side, FactionId | null>, content: ContentPack): GameState {
  const avgLevel = (side: Side) => {
    const us = log.units.filter(u => u.side === side)
    return Math.round(us.reduce((a, u) => a + u.level, 0) / us.length)
  }
  let s: GameState = state
  for (const side of ['attacker', 'defender'] as const) {
    const factionId = sides[side]
    if (!factionId) continue
    const enemyLevel = avgLevel(side === 'attacker' ? 'defender' : 'attacker')
    const bonus = content.balance.regions[factionId]?.expBonus ?? 0
    for (const u of log.units.filter(x => x.side === side)) {
      const faction = s.factions.find(f => f.id === factionId)!
      const mon = faction.pokemon.find(p => p.id === u.pokemonId)
      if (!mon) continue
      const updated: PokemonInstance = { ...mon, hp: u.hpEnd, lastBattleTurn: s.turn, faintedTurn: u.fainted ? s.turn : mon.faintedTurn }
      s = { ...s, factions: s.factions.map(f => (f.id === factionId ? { ...f, pokemon: f.pokemon.map(p => (p.id === mon.id ? updated : p)) } : f)) }
      const exp = battleExp(updated, content.species[mon.species]!, enemyLevel, { won: log.result.winner === side, fainted: u.fainted, kind: log.kind }, bonus, content)
      s = gainExp(s, factionId, mon.id, exp, content, true)
    }
  }
  const counts = log.kind !== 'mock'
  return {
    ...s,
    tension: counts ? { battles: s.tension.battles + 1, fainted: s.tension.fainted + log.units.filter(u => u.fainted).length } : s.tension,
    log: [...s.log, { turn: s.turn, type: 'battle-resolved', kind: log.kind, attacker: sides.attacker, defender: sides.defender, winner: log.result.winner, reason: log.result.reason }],
  }
}
