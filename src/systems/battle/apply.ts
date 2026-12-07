/**
 * Applies a finished battle to the game state (SPEC-battle §10, SPEC-delta-exp-gender §1):
 * persistent HP, fainted marker, exp for every deployed pokemon in proportion to the enemies the
 * side knocked out (per-battle level cap, higher below Lv30), "fought this month" marker and
 * world-tension counters.
 */
import { lineExpBonus } from '../trainers/abilities.ts'
import type { ContentPack } from '../../content/load.ts'
import type { Species } from '../../content/schema.ts'
import type { FactionId, GameLength, GameState, PokemonInstance } from '../../core/types.ts'
import { gainExp } from '../roster/evolution.ts'
import { expForLevel, levelForExp, MAX_LEVEL } from '../roster/exp.ts'
import type { BattleKind, BattleLog, Side } from './types.ts'

/** Exp multiplier for the game length (balance.battle.exp.expRateByLength, CX6). */
export function expRate(length: GameLength, content: ContentPack): number {
  const r = content.balance.battle.exp.expRateByLength
  return length === 24 ? r.short : length === 36 ? r.standard : r.long
}

function levelCap(level: number, content: ContentPack): number {
  const X = content.balance.battle.exp
  if (level < X.lowLevelCap.belowLevel) return X.lowLevelCap.levels
  return level >= X.highLevelCap.fromLevel ? X.highLevelCap.levels : X.maxLevelsPerBattle
}

function capExp(mon: PokemonInstance, species: Species, raw: number, content: ContentPack): number {
  const cap = expForLevel(species.growthRate, Math.min(MAX_LEVEL, mon.level + levelCap(mon.level, content))) - mon.exp
  return Math.max(0, Math.min(raw, cap))
}

/**
 * Level-difference factor for one knocked-out enemy: 1 when it is not below us, falling linearly
 * to `floor` when it is `floorAt` or more levels below (no farming weak enemies).
 */
export function levelDiffFactor(myLevel: number, enemyLevel: number, content: ContentPack): number {
  const D = content.balance.battle.exp.levelDiff
  const below = myLevel - enemyLevel
  if (below <= 0) return 1
  if (below >= D.floorAt) return D.floor
  return 1 - (1 - D.floor) * (below / D.floorAt)
}

/**
 * Exp for one deployed unit: each enemy its side knocked out is worth "one level at the level
 * reached so far" × perKnockOut × level-difference factor, so N knock-outs of equal-level enemies
 * give about N levels. Win or loss and fainting do not matter. Battle-kind multiplier and region
 * bonus included; capped per battle.
 */
export function battleExp(mon: PokemonInstance, species: Species, koLevels: readonly number[], kind: BattleKind, regionBonus: number, content: ContentPack, rate = 1): number {
  if (mon.level >= MAX_LEVEL || koLevels.length === 0) return 0
  const X = content.balance.battle.exp
  const curve = (l: number) => expForLevel(species.growthRate, l)
  const mult = (X.kindMultiplier[kind] ?? 1) * (1 + regionBonus) * rate
  let exp = mon.exp
  for (const lv of koLevels) {
    const level = Math.min(MAX_LEVEL - 1, levelForExp(species.growthRate, exp))
    exp += X.perKnockOut * (curve(level + 1) - curve(level)) * levelDiffFactor(mon.level, lv, content) * mult
  }
  return capExp(mon, species, Math.round(exp - mon.exp), content)
}

/**
 * World tension after a real battle (SPEC, plan U5/T7): +perBattle, +perFainted per fainted
 * pokemon, +perLegendBattle when a legendary fought on either side; capped at 100, no decay.
 */
export function addTension(t: GameState['tension'], log: BattleLog, content: ContentPack): GameState['tension'] {
  const T = content.balance.battle.tension
  const fainted = log.units.filter(u => u.fainted).length
  const legend = log.units.some(u => content.species[u.species]?.isLegendary || content.species[u.species]?.isMythical)
  const value = Math.min(100, Math.round((t.value + T.perBattle + T.perFainted * fainted + (legend ? T.perLegendBattle : 0)) * 10) / 10)
  return { battles: t.battles + 1, fainted: t.fainted + fainted, value }
}

export function applyBattleResult(state: GameState, log: BattleLog, sides: Record<Side, FactionId | null>, content: ContentPack): GameState {
  // Levels of the enemies each side knocked out (a fainted unit of side X was knocked out by the other side).
  const knockedOut = (side: Side) => log.units.filter(u => u.side !== side && u.fainted).map(u => u.level)
  let s: GameState = state
  for (const side of ['attacker', 'defender'] as const) {
    const factionId = sides[side]
    if (!factionId) continue
    const bonus = content.balance.regions[factionId]?.expBonus ?? 0
    const ours = log.units.filter(x => x.side === side)
    const kos = knockedOut(side)
    for (const u of ours) {
      const faction = s.factions.find(f => f.id === factionId)!
      const mon = faction.pokemon.find(p => p.id === u.pokemonId)
      if (!mon) continue
      const updated: PokemonInstance = { ...mon, hp: u.hpEnd, lastBattleTurn: s.turn, faintedTurn: u.fainted ? s.turn : mon.faintedTurn }
      s = { ...s, factions: s.factions.map(f => (f.id === factionId ? { ...f, pokemon: f.pokemon.map(p => (p.id === mon.id ? updated : p)) } : f)) }
      const species = content.species[mon.species]!
      // Silver: battleWinExpBonus when this side won.
      const winBonus = log.result.winner === side ? (content.balance.trainers[faction.trainerId]?.battleWinExpBonus ?? 0) : 0
      const exp = battleExp(updated, species, kos, log.kind, bonus + winBonus + lineExpBonus(faction, mon.species, content), content, expRate(s.length, content))
      s = gainExp(s, factionId, mon.id, exp, content, true)
    }
  }
  // World tension counts war only (invasions, rebel and uprising suppression); league and mock battles do not (user decision, phase 5).
  const counts = log.kind === 'war'
  return {
    ...s,
    tension: counts ? addTension(s.tension, log, content) : s.tension,
    log: [...s.log, { turn: s.turn, type: 'battle-resolved', kind: log.kind, attacker: sides.attacker, defender: sides.defender, winner: log.result.winner, reason: log.result.reason }],
  }
}
