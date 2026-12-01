/** roster: pokemon instances, roster cap (SPEC 보유 상한) and release. */
import type { ContentPack } from '../../content/load.ts'
import type { Balance } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { createRng, next } from '../../core/rng.ts'
import type { Command, Faction, FactionId, GameState, PokemonInstance } from '../../core/types.ts'
import { expForLevel } from './exp.ts'
import { maxHp } from './stats.ts'

export function rosterCap(faction: Faction, balance: Balance): number {
  return balance.roster.baseCap + faction.badges * balance.roster.capPerBadge
}

export function speciesOf(content: ContentPack, id: string) {
  const s = content.species[id]
  if (!s) throw new Error(`unknown species "${id}"`)
  return s
}

/**
 * Hidden variant of the n-th pokemon of a game, in [0, 1). Derived from the seed alone
 * (not the game RNG stream), so it never shifts other random draws.
 */
export function pokemonVariant(seed: number, n: number): number {
  return next(createRng((seed ^ Math.imul(n, 0x9e3779b1)) >>> 0)).value
}

/** A fresh instance at full HP with the exp matching its level. */
export function makePokemon(id: string, species: string, level: number, content: ContentPack, acquiredTurn = 0, variant = 0): PokemonInstance {
  const sp = speciesOf(content, species)
  return { id, species, level, exp: expForLevel(sp.growthRate, level), hp: maxHp(sp, level, content.balance), faintedTurn: null, acquiredTurn, lastBattleTurn: null, variant }
}

/** Adds a pokemon if the roster has room; otherwise logs roster-full. */
export function addPokemon(state: GameState, factionId: FactionId, species: string, level: number, content: ContentPack): { state: GameState; added: boolean; pokemonId?: string } {
  const faction = state.factions.find(f => f.id === factionId)
  if (!faction) throw new Error(`unknown faction "${factionId}"`)
  if (faction.pokemon.length >= rosterCap(faction, content.balance)) {
    return { state: { ...state, log: [...state.log, { turn: state.turn, type: 'roster-full', faction: factionId, species }] }, added: false }
  }
  const id = `pk-${state.nextPokemonId}`
  const mon = makePokemon(id, species, level, content, state.turn, pokemonVariant(state.seed, state.nextPokemonId))
  return {
    added: true,
    pokemonId: id,
    state: {
      ...state,
      nextPokemonId: state.nextPokemonId + 1,
      factions: state.factions.map(f => (f.id === factionId ? { ...f, pokemon: [...f.pokemon, mon] } : f)),
      log: [...state.log, { turn: state.turn, type: 'pokemon-added', faction: factionId, pokemonId: id, species, level }],
    },
  }
}

type Release = Extract<Command, { type: 'release-pokemon' }>

export const releasePokemon: CommandHandler<Release> = {
  validate(state, cmd) {
    const f = state.factions.find(x => x.id === cmd.faction)!
    return f.pokemon.some(p => p.id === cmd.pokemonId) ? null : `unknown pokemon "${cmd.pokemonId}"`
  },
  apply(state, cmd) {
    return {
      ...state,
      factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, pokemon: f.pokemon.filter(p => p.id !== cmd.pokemonId) } : f)),
      log: [...state.log, { turn: state.turn, type: 'pokemon-released', faction: cmd.faction, pokemonId: cmd.pokemonId }],
    }
  },
}
