/**
 * roster: monthly wild encounters and capture (SPEC 포획).
 * Encounters are drawn at month end for the next month; unresolved ones expire.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Balance, EncounterEntry, Species } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { chance, int, pick, weighted, type Draw, type RngState } from '../../core/rng.ts'
import type { Command, Encounter, Faction, GameEvent, GameState } from '../../core/types.ts'
import { buildingLevel, canAfford, payCost } from '../economy/buildings.ts'
import { addPokemon, encounterGender, rosterCap, rosterCount } from './pokemon.ts'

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

    let i = 0
    const drawAt = (nodeId: string, guaranteed: boolean) => {
      const entry = weighted(rng, content.encounters[nodeId]!.map(e => ({ item: e, weight: e.weight })))
      const level = wildLevel(entry.rng, entry.value, monthsElapsed, content.balance)
      rng = level.rng
      const id = `en-${monthsElapsed}-${f.id}-${i++}`
      encounters.push({ id, faction: f.id, nodeId, species: entry.value.species, level: level.value, guaranteed, gender: encounterGender(state.seed, id, entry.value.species, content) })
    }
    // SPEC-delta-balance-capture §5: each owned node gives `level` encounters a month.
    for (const n of owned) for (let k = 0; k < n.level; k++) drawAt(n.id, false)
    const special = chance(rng, c.guaranteedEventChance)
    rng = special.rng
    if (special.value) {
      const node = pick(rng, owned)
      rng = node.rng
      drawAt(node.value.id, true)
    }
  }
  return { ...state, rng, encounters, log }
}

/** Encounters this faction gets each month (sum of owned node levels with an encounter table). */
export function monthlyEncounterSlots(state: GameState, factionId: string, content: ContentPack): number {
  return state.nodes.filter(n => n.owner === factionId && (content.encounters[n.id]?.length ?? 0) > 0).reduce((a, n) => a + n.level, 0)
}

export function captureChance(species: Species, faction: Faction, content: ContentPack): number {
  const c = content.balance.capture
  const bonus = content.balance.regions[faction.id]?.captureBonus ?? 0
  const base = c.floor + (c.ceiling - c.floor) * (species.captureRate / 255)
  const shop = buildingLevel(faction, 'friendly-shop') * c.shopBonusPerLevel
  return Math.min(1, base * c.ballModifier * (1 + bonus) + shop)
}

type UpgradeNode = Extract<Command, { type: 'upgrade-node' }>

export const upgradeNode: CommandHandler<UpgradeNode> = {
  validate(state, cmd, content) {
    const node = state.nodes.find(n => n.id === cmd.nodeId)
    if (!node) return `unknown node "${cmd.nodeId}"`
    if (node.owner !== cmd.faction) return 'node is not yours'
    const cost = content.balance.capture.nodeLevelCosts[node.level - 1]
    if (!cost) return `already at max level ${content.balance.capture.nodeLevelCosts.length + 1}`
    const f = state.factions.find(x => x.id === cmd.faction)!
    if (!canAfford(f.resources, cost)) return 'not enough resources'
    return null
  },
  apply(state, cmd, content) {
    const node = state.nodes.find(n => n.id === cmd.nodeId)!
    const cost = content.balance.capture.nodeLevelCosts[node.level - 1]!
    return {
      ...state,
      nodes: state.nodes.map(n => (n.id === cmd.nodeId ? { ...n, level: n.level + 1 } : n)),
      factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, resources: payCost(f.resources, cost) } : f)),
      log: [...state.log, { turn: state.turn, type: 'node-upgraded', faction: cmd.faction, nodeId: cmd.nodeId, level: node.level + 1 }],
    }
  },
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
    if (rosterCount(f, content) >= rosterCap(f, content.balance)) return 'roster full'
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
    const added = addPokemon(s, cmd.faction, enc.species, enc.level, content, enc.gender)
    s = added.state
    return { ...s, log: [...s.log, { turn: s.turn, type: 'capture-succeeded', faction: cmd.faction, species: enc.species, level: enc.level, pokemonId: added.pokemonId! }] }
  },
}

export const skipEncounter: CommandHandler<Skip> = {
  validate: (state, cmd) => (ownEncounter(state, cmd) ? null : `no open encounter "${cmd.encounterId}" for this faction`),
  apply: (state, cmd) => ({ ...state, encounters: state.encounters.filter(e => e.id !== cmd.encounterId) }),
}
