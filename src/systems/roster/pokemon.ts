/** roster: pokemon instances, roster cap (SPEC 보유 상한) and release. */
import type { ContentPack } from '../../content/load.ts'
import type { Balance } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { createRng, next } from '../../core/rng.ts'
import type { Command, Faction, FactionId, GameState, PokemonGender, PokemonInstance } from '../../core/types.ts'
import { expForLevel } from './exp.ts'
import { maxHp } from './stats.ts'

/** Adds species to the faction's 도감 (sorted, no duplicates). Returns the same object when nothing is new. */
export function recordDex(f: Faction, species: readonly string[]): Faction {
  const fresh = species.filter(s => !f.dex.includes(s))
  return fresh.length ? { ...f, dex: [...new Set([...f.dex, ...fresh])].sort() } : f
}

/** Pokemon that count toward the roster cap: legendaries do not (they are unique and must be claimable). */
export function rosterCount(faction: Faction, content: ContentPack): number {
  return faction.pokemon.filter(p => !(content.species[p.species]?.isLegendary || content.species[p.species]?.isMythical)).length
}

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
  return seededUnit(seed, n, 0x9e3779b1)
}

/** A [0, 1) draw from the seed and a number (salted per use), independent of the game RNG stream. */
function seededUnit(seed: number, n: number, salt: number): number {
  return next(createRng((seed ^ Math.imul(n, salt)) >>> 0)).value
}

/** Gender from the species' original ratio (eighths female, -1 genderless) and a [0, 1) roll. */
export function genderFor(genderRate: number, roll: number): PokemonGender {
  if (genderRate < 0) return 'genderless'
  return roll < genderRate / 8 ? 'female' : 'male'
}

/** Seeded gender of the n-th pokemon of a game (or of an encounter, keyed by its own number). */
export function seededGender(seed: number, n: number, species: string, content: ContentPack): PokemonGender {
  return genderFor(speciesOf(content, species).genderRate, seededUnit(seed, n, 0x85ebca6b))
}

/** Gender of an encounter: seeded by its id, so it is known before capture. */
export function encounterGender(seed: number, encounterId: string, species: string, content: ContentPack): PokemonGender {
  let h = 2166136261
  for (let i = 0; i < encounterId.length; i++) h = Math.imul(h ^ encounterId.charCodeAt(i), 16777619)
  return seededGender(seed, h >>> 0, species, content)
}

/** A fresh instance at full HP with the exp matching its level. */
export function makePokemon(id: string, species: string, level: number, content: ContentPack, acquiredTurn = 0, variant = 0, gender?: PokemonGender): PokemonInstance {
  const sp = speciesOf(content, species)
  return {
    id, species, level, exp: expForLevel(sp.growthRate, level), hp: maxHp(sp, level, content.balance), faintedTurn: null, acquiredTurn, lastBattleTurn: null,
    variant, gender: gender ?? genderFor(sp.genderRate, 0.5),
  }
}

/** Adds a pokemon if the roster has room; otherwise logs roster-full. */
export function addPokemon(state: GameState, factionId: FactionId, species: string, level: number, content: ContentPack, gender?: PokemonGender): { state: GameState; added: boolean; pokemonId?: string } {
  const faction = state.factions.find(f => f.id === factionId)
  if (!faction) throw new Error(`unknown faction "${factionId}"`)
  const legendary = content.species[species]?.isLegendary || content.species[species]?.isMythical
  if (!legendary && rosterCount(faction, content) >= rosterCap(faction, content.balance)) {
    return { state: { ...state, log: [...state.log, { turn: state.turn, type: 'roster-full', faction: factionId, species }] }, added: false }
  }
  const id = `pk-${state.nextPokemonId}`
  const n = state.nextPokemonId
  const mon = makePokemon(id, species, level, content, state.turn, pokemonVariant(state.seed, n), gender ?? seededGender(state.seed, n, species, content))
  return {
    added: true,
    pokemonId: id,
    state: {
      ...state,
      nextPokemonId: state.nextPokemonId + 1,
      factions: state.factions.map(f => (f.id === factionId ? recordDex({ ...f, pokemon: [...f.pokemon, mon] }, [species]) : f)),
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
      // Released pokemon leave their squad; a squad left empty is broken up.
      factions: state.factions.map(f => (f.id === cmd.faction
        ? {
            ...f,
            pokemon: f.pokemon.filter(p => p.id !== cmd.pokemonId),
            squads: f.squads.map(s => ({ ...s, pokemonIds: s.pokemonIds.filter(id => id !== cmd.pokemonId) })).filter(s => s.pokemonIds.length > 0),
            training: f.training.filter(id => id !== cmd.pokemonId),
            trainingSince: Object.fromEntries(Object.entries(f.trainingSince).filter(([id]) => id !== cmd.pokemonId)),
          }
        : f)),
      log: [...state.log, { turn: state.turn, type: 'pokemon-released', faction: cmd.faction, pokemonId: cmd.pokemonId }],
    }
  },
}
