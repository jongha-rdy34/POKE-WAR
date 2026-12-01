/**
 * roster: monthly wild encounters and capture (SPEC 포획).
 * Encounters are drawn at month end for the next month; unresolved ones expire.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Balance, EncounterEntry, Species } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { chance, int, pick, weighted, type Draw, type RngState } from '../../core/rng.ts'
import type { Command, Encounter, Faction, GameEvent, GameState } from '../../core/types.ts'
import { addPokemon, rosterCap } from './pokemon.ts'

export function wildLevel(rng: RngState, entry: EncounterEntry, monthsElapsed: number, balance: Balance): Draw<number> {
  const c = balance.capture
  const top = Math.min(entry.maxLevel, entry.minLevel + c.maxLevelSpread)
  const base = int(rng, entry.minLevel, top)
  return { value: Math.min(100, base.value + Math.floor(monthsElapsed * c.wildLevelPerMonth)), rng: base.rng }
}

/** Replaces all open encounters with a fresh draw for every faction. */
export function generateEncounters(state: GameState, content: ContentPack, monthsElapsed: number): GameState {
  const c = content.balance.capture
  let rng = state.rng
  const log: GameEvent[] = [...state.log]
  const encounters: Encounter[] = []

  for (const f of state.factions) {
    const stale = state.encounters.filter(e => e.faction === f.id).length
    if (stale > 0) log.push({ turn: state.turn, type: 'encounters-expired', faction: f.id, count: stale })
    const owned = state.nodes.filter(n => n.owner === f.id && (content.encounters[n.id]?.length ?? 0) > 0)
    if (owned.length === 0) continue

    const draw = (guaranteed: boolean, i: number) => {
      const node = pick(rng, owned)
      const entry = weighted(node.rng, content.encounters[node.value.id]!.map(e => ({ item: e, weight: e.weight })))
      const level = wildLevel(entry.rng, entry.value, monthsElapsed, content.balance)
      rng = level.rng
      encounters.push({ id: `en-${monthsElapsed}-${f.id}-${i}`, faction: f.id, nodeId: node.value.id, species: entry.value.species, level: level.value, guaranteed })
    }
    for (let i = 0; i < c.encountersPerMonth; i++) draw(false, i)
    const special = chance(rng, c.guaranteedEventChance)
    rng = special.rng
    if (special.value) draw(true, c.encountersPerMonth)
  }
  return { ...state, rng, encounters, log }
}

export function captureChance(species: Species, faction: Faction, content: ContentPack): number {
  const bonus = content.balance.regions[faction.id]?.captureBonus ?? 0
  return Math.min(1, (species.captureRate / 255) * content.balance.capture.ballModifier * (1 + bonus))
}

type Attempt = Extract<Command, { type: 'attempt-capture' }>
type Skip = Extract<Command, { type: 'skip-encounter' }>

function ownEncounter(state: GameState, cmd: Attempt | Skip): Encounter | undefined {
  return state.encounters.find(e => e.id === cmd.encounterId && e.faction === cmd.faction)
}

export const attemptCapture: CommandHandler<Attempt> = {
  validate(state, cmd, content) {
    if (!ownEncounter(state, cmd)) return `no open encounter "${cmd.encounterId}" for this faction`
    const f = state.factions.find(x => x.id === cmd.faction)!
    if ((f.resources.pokeballs ?? 0) < 1) return 'not enough pokeballs'
    if (f.pokemon.length >= rosterCap(f, content.balance)) return 'roster full'
    return null
  },
  apply(state, cmd, content) {
    const enc = ownEncounter(state, cmd)!
    const faction = state.factions.find(f => f.id === cmd.faction)!
    const roll = chance(state.rng, captureChance(content.species[enc.species]!, faction, content))
    const success = enc.guaranteed || roll.value
    let s: GameState = {
      ...state,
      rng: roll.rng,
      encounters: state.encounters.filter(e => e.id !== enc.id),
      factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, resources: { ...f.resources, pokeballs: f.resources.pokeballs! - 1 } } : f)),
    }
    if (!success) return { ...s, log: [...s.log, { turn: s.turn, type: 'capture-failed', faction: cmd.faction, species: enc.species, level: enc.level }] }
    const added = addPokemon(s, cmd.faction, enc.species, enc.level, content)
    s = added.state
    return { ...s, log: [...s.log, { turn: s.turn, type: 'capture-succeeded', faction: cmd.faction, species: enc.species, level: enc.level, pokemonId: added.pokemonId! }] }
  },
}

export const skipEncounter: CommandHandler<Skip> = {
  validate: (state, cmd) => (ownEncounter(state, cmd) ? null : `no open encounter "${cmd.encounterId}" for this faction`),
  apply: (state, cmd) => ({ ...state, encounters: state.encounters.filter(e => e.id !== cmd.encounterId) }),
}
