/**
 * roster: experience, level-up and evolution (SPEC 성장).
 *  - level evolutions happen automatically when exp crosses the level (can chain)
 *  - stone evolutions: `evolve` command, one evolution stone or an expensive pokedollar fallback
 *  - trade evolutions: `evolve` command, needs the exchange building (cost × its effect)
 *  - other triggers (friendship, time, known move…) are not supported yet
 */
import type { ContentPack } from '../../content/load.ts'
import type { EvolutionLink } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, FactionId, GameEvent, GameState, PokemonInstance, Resources } from '../../core/types.ts'
import { buildingEffect, buildingLevel } from '../economy/buildings.ts'
import { expForLevel, levelForExp, MAX_LEVEL } from './exp.ts'
import { computeStats, maxHp } from './stats.ts'

/** Keeps damage taken: HP moves by the change in max HP; fainted stays at 0. */
export function changeForm(mon: PokemonInstance, species: string, level: number, content: ContentPack): PokemonInstance {
  const before = maxHp(content.species[mon.species]!, mon.level, content.balance)
  const after = maxHp(content.species[species]!, level, content.balance)
  return { ...mon, species, level, hp: mon.hp === 0 ? 0 : Math.max(1, mon.hp + after - before) }
}

function updateMon(state: GameState, factionId: FactionId, mon: PokemonInstance, events: GameEvent[]): GameState {
  return {
    ...state,
    factions: state.factions.map(f => (f.id === factionId ? { ...f, pokemon: f.pokemon.map(p => (p.id === mon.id ? mon : p)) } : f)),
    log: [...state.log, ...events],
  }
}

/** Parsed `key=value` pairs of a PokeAPI condition string ("relative_physical_stats=1, gender=2"). */
function detailOf(link: EvolutionLink): Record<string, string> {
  return Object.fromEntries((link.detail ?? '').split(',').map(p => p.trim().split('=')).filter(kv => kv.length === 2).map(([k, v]) => [k!.trim(), v!.trim()]))
}

/** Female when the hidden variant is below the species' original female ratio (balance, default 0.5). */
export function isFemale(mon: PokemonInstance, content: ContentPack): boolean {
  return mon.variant < (content.balance.evolution.femaleRatio?.[mon.species] ?? 0.5)
}

/**
 * Sign of Attack − Defense for Tyrogue's branch. Stats use the fixed IV/EV (SPEC), so the
 * real comparison ties for equal base stats; a tie is split by the hidden variant into
 * thirds (> / < / =) so every branch stays reachable.
 */
export function physicalBalance(mon: PokemonInstance, content: ContentPack): -1 | 0 | 1 {
  const st = computeStats(content.species[mon.species]!, mon.level, content.balance)
  if (st.attack !== st.defense) return st.attack > st.defense ? 1 : -1
  return mon.variant < 1 / 3 ? 1 : mon.variant < 2 / 3 ? -1 : 0
}

/** Whether the link's stat/gender conditions hold for this pokemon (level and item are checked elsewhere). */
export function conditionsMet(mon: PokemonInstance, link: EvolutionLink, content: ContentPack): boolean {
  const d = detailOf(link)
  if (d.relative_physical_stats !== undefined && Number(d.relative_physical_stats) !== physicalBalance(mon, content)) return false
  if (d.gender !== undefined && (d.gender === '1') !== isFemale(mon, content)) return false
  return true
}

const genderReason = (link: EvolutionLink) => (detailOf(link).gender === '1' ? 'only female pokemon evolve this way' : 'only male pokemon evolve this way')

/**
 * The level evolution this pokemon takes now, or null (review I4). Conditions from PokeAPI:
 *  - relative_physical_stats=1/-1/0 → Attack >, <, = Defense (physicalBalance)
 *  - gender=1 (female) / gender=2 (male) → isFemale
 * Several unconditioned links at once (Wurmple: personality) → picked by variant in equal shares.
 */
export function levelEvolution(mon: PokemonInstance, content: ContentPack): string | null {
  const open = content.species[mon.species]!.evolution.to.filter(l => l.trigger === 'level' && l.minLevel !== undefined && mon.level >= l.minLevel)
  const allowed = open.filter(l => conditionsMet(mon, l, content))
  if (allowed.length === 0) return null
  return allowed[Math.min(allowed.length - 1, Math.floor(mon.variant * allowed.length))]!.species
}

/** Adds exp (with the faction's region exp bonus unless `raw`), levels up and applies level evolutions. */
export function gainExp(state: GameState, factionId: FactionId, pokemonId: string, amount: number, content: ContentPack, raw = false): GameState {
  const faction = state.factions.find(f => f.id === factionId)!
  let mon = faction.pokemon.find(p => p.id === pokemonId)
  if (!mon || amount <= 0) return state
  const bonus = raw ? 0 : (content.balance.regions[factionId]?.expBonus ?? 0)
  const exp = mon.exp + Math.floor(amount * (1 + bonus))
  const events: GameEvent[] = []
  const level = levelForExp(content.species[mon.species]!.growthRate, exp)
  if (level > mon.level) {
    mon = changeForm({ ...mon, exp }, mon.species, level, content)
    events.push({ turn: state.turn, type: 'level-up', faction: factionId, pokemonId, level })
  } else {
    mon = { ...mon, exp }
  }
  for (;;) {
    const into = levelEvolution(mon, content)
    if (!into) break
    events.push({ turn: state.turn, type: 'evolved', faction: factionId, pokemonId, from: mon.species, to: into })
    mon = changeForm(mon, into, mon.level, content)
  }
  return updateMon(state, factionId, mon, events)
}

type Evolve = Extract<Command, { type: 'evolve' }>

/** What an evolve command would cost, or a rejection reason. */
function evolveCost(state: GameState, cmd: Evolve, content: ContentPack): { cost: Resources } | { reason: string } {
  const faction = state.factions.find(f => f.id === cmd.faction)!
  const mon = faction.pokemon.find(p => p.id === cmd.pokemonId)
  if (!mon) return { reason: `unknown pokemon "${cmd.pokemonId}"` }
  const link = content.species[mon.species]!.evolution.to.find(l => l.species === cmd.into)
  if (!link) return { reason: `${mon.species} cannot evolve into ${cmd.into}` }
  const E = content.balance.evolution
  const have = (r: string) => faction.resources[r] ?? 0
  switch (link.trigger) {
    case 'level':
      return { reason: 'evolves by level (gain exp)' }
    case 'stone':
      if (!conditionsMet(mon, link, content)) return { reason: genderReason(link) }
      if (have(E.stoneResource) >= E.stoneCost) return { cost: { [E.stoneResource]: E.stoneCost } }
      if (have('pokedollar') >= E.stoneAlternativePokedollar) return { cost: { pokedollar: E.stoneAlternativePokedollar } }
      return { reason: 'needs an evolution stone or pokedollars for the alternative' }
    case 'trade': {
      if (buildingLevel(faction, 'exchange') === 0) return { reason: 'trade evolution needs the exchange building' }
      const price = Math.round(E.tradePokedollar * buildingEffect(faction, 'exchange', content))
      return have('pokedollar') >= price ? { cost: { pokedollar: price } } : { reason: 'not enough pokedollars' }
    }
    case 'other':
      return { reason: `special evolution condition not supported yet (${link.detail ?? 'other'})` }
  }
}

export const evolvePokemon: CommandHandler<Evolve> = {
  validate(state, cmd, content) {
    const r = evolveCost(state, cmd, content)
    return 'reason' in r ? r.reason : null
  },
  apply(state, cmd, content) {
    const { cost } = evolveCost(state, cmd, content) as { cost: Resources }
    const faction = state.factions.find(f => f.id === cmd.faction)!
    const mon = faction.pokemon.find(p => p.id === cmd.pokemonId)!
    const paid = Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, (faction.resources[k] ?? 0) - v]))
    const s: GameState = { ...state, factions: state.factions.map(f => (f.id === cmd.faction ? { ...f, resources: { ...f.resources, ...paid } } : f)) }
    return updateMon(s, cmd.faction, changeForm(mon, cmd.into, mon.level, content), [
      { turn: state.turn, type: 'evolved', faction: cmd.faction, pokemonId: mon.id, from: mon.species, to: cmd.into },
    ])
  },
}

type RareCandy = Extract<Command, { type: 'use-rare-candy' }>

/** One rare candy = exactly the exp to the next level (no region bonus). */
export const useRareCandy: CommandHandler<RareCandy> = {
  validate(state, cmd, content) {
    const f = state.factions.find(x => x.id === cmd.faction)!
    const mon = f.pokemon.find(p => p.id === cmd.pokemonId)
    if (!mon) return `unknown pokemon "${cmd.pokemonId}"`
    if (mon.level >= MAX_LEVEL) return 'already at max level'
    if ((f.resources[content.balance.roster.rareCandyResource] ?? 0) < 1) return 'no rare candy'
    return null
  },
  apply(state, cmd, content) {
    const res = content.balance.roster.rareCandyResource
    const f = state.factions.find(x => x.id === cmd.faction)!
    const mon = f.pokemon.find(p => p.id === cmd.pokemonId)!
    const need = expForLevel(content.species[mon.species]!.growthRate, mon.level + 1) - mon.exp
    const paid: GameState = {
      ...state,
      factions: state.factions.map(x => (x.id === cmd.faction ? { ...x, resources: { ...x.resources, [res]: x.resources[res]! - 1 } } : x)),
    }
    return gainExp(paid, cmd.faction, cmd.pokemonId, need, content, true)
  },
}
