/**
 * Applies a finished battle to the game state (SPEC-battle §10, SPEC-delta-balance-capture §1):
 * persistent HP, fainted marker, exp for knock-outs only (catch-up on victory, per-battle level cap,
 * higher cap below Lv30), "fought this month" marker and world-tension counters.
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

function levelCap(level: number, content: ContentPack): number {
  const X = content.balance.battle.exp
  return level < X.lowLevelCap.belowLevel ? X.lowLevelCap.levels : X.maxLevelsPerBattle
}

function capExp(mon: PokemonInstance, species: Species, raw: number, content: ContentPack): number {
  const cap = expForLevel(species.growthRate, Math.min(MAX_LEVEL, mon.level + levelCap(mon.level, content))) - mon.exp
  return Math.max(0, Math.min(raw, cap))
}

const multiplier = (ctx: ExpContext, content: ContentPack) => {
  const X = content.balance.battle.exp
  return (ctx.won ? 1 : X.lossMultiplier) * (X.kindMultiplier[ctx.kind] ?? 1) * (ctx.fainted ? X.faintMultiplier : 1)
}

/** Base exp share per knock-out: base × exp to the next level. */
function baseShare(mon: PokemonInstance, species: Species, content: ContentPack): number {
  const curve = (l: number) => expForLevel(species.growthRate, l)
  return content.balance.battle.exp.base * (curve(mon.level + 1) - curve(mon.level))
}

/**
 * Exp for one unit from the levels of the enemies it knocked out (one entry per knock-out).
 * Region bonus included; capped per battle.
 */
export function battleExp(mon: PokemonInstance, species: Species, koLevels: readonly number[], ctx: ExpContext, regionBonus: number, content: ContentPack): number {
  if (mon.level >= MAX_LEVEL || koLevels.length === 0) return 0
  const X = content.balance.battle.exp
  const curve = (l: number) => expForLevel(species.growthRate, l)
  let raw = 0
  for (const lv of koLevels) {
    raw += baseShare(mon, species, content) + (ctx.won ? X.catchUp * Math.max(0, curve(lv) - mon.exp) : 0)
  }
  return capExp(mon, species, Math.round(raw * multiplier(ctx, content) * (1 + regionBonus)), content)
}

export function applyBattleResult(state: GameState, log: BattleLog, sides: Record<Side, FactionId | null>, content: ContentPack): GameState {
  const X = content.balance.battle.exp
  const kos = new Map<number, number[]>() // killer unit → levels of the units it knocked out
  for (const e of log.events) {
    if (e.type !== 'faint') continue
    kos.set(e.by, [...(kos.get(e.by) ?? []), log.units[e.unit]!.level])
  }
  let s: GameState = state
  for (const side of ['attacker', 'defender'] as const) {
    const factionId = sides[side]
    if (!factionId) continue
    const bonus = content.balance.regions[factionId]?.expBonus ?? 0
    const ours = log.units.filter(x => x.side === side)
    const teamKos = ours.reduce((n, u) => n + (kos.get(u.unit)?.length ?? 0), 0)
    for (const u of ours) {
      const faction = s.factions.find(f => f.id === factionId)!
      const mon = faction.pokemon.find(p => p.id === u.pokemonId)
      if (!mon) continue
      const updated: PokemonInstance = { ...mon, hp: u.hpEnd, lastBattleTurn: s.turn, faintedTurn: u.fainted ? s.turn : mon.faintedTurn }
      s = { ...s, factions: s.factions.map(f => (f.id === factionId ? { ...f, pokemon: f.pokemon.map(p => (p.id === mon.id ? updated : p)) } : f)) }
      const species = content.species[mon.species]!
      const ctx = { won: log.result.winner === side, fainted: u.fainted, kind: log.kind }
      const mine = kos.get(u.unit) ?? []
      const exp = mine.length > 0
        ? battleExp(updated, species, mine, ctx, bonus, content)
        : capExp(updated, species, Math.round(X.participantShare * teamKos * baseShare(updated, species, content) * multiplier(ctx, content) * (1 + bonus)), content)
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
