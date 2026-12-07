/**
 * roster: experience, level-up and evolution (SPEC 성장).
 *  - level evolutions happen automatically when exp crosses the level (can chain)
 *  - stone evolutions: `evolve` command, one evolution stone or an expensive pokedollar fallback
 *  - trade evolutions: `evolve` command, needs the exchange building (cost × its effect)
 *  - other triggers (friendship, time, known move…) are not supported yet
 */
import { lineExpBonus } from '../trainers/abilities.ts'
import type { ContentPack } from '../../content/load.ts'
import type { EvolutionLink } from '../../content/schema.ts'
import type { CommandHandler } from '../../core/commands.ts'
import type { Command, FactionId, GameEvent, GameState, PokemonInstance, Resources } from '../../core/types.ts'
import { buildingEffect, buildingLevel, stoneAlternativePrice } from '../economy/buildings.ts'
import { expForLevel, levelForExp, MAX_LEVEL } from './exp.ts'
import { addPokemon, recordDex, rosterCap, rosterCount } from './pokemon.ts'
import { maxHp } from './stats.ts'

/** Keeps damage taken: HP moves by the change in max HP; fainted stays at 0. */
export function changeForm(mon: PokemonInstance, species: string, level: number, content: ContentPack): PokemonInstance {
  const before = maxHp(content.species[mon.species]!, mon.level, content.balance)
  const after = maxHp(content.species[species]!, level, content.balance)
  return { ...mon, species, level, hp: mon.hp === 0 ? 0 : Math.max(1, mon.hp + after - before) }
}

function updateMon(state: GameState, factionId: FactionId, mon: PokemonInstance, events: GameEvent[]): GameState {
  return {
    ...state,
    factions: state.factions.map(f => (f.id === factionId
      ? recordDex({ ...f, pokemon: f.pokemon.map(p => (p.id === mon.id ? mon : p)) }, events.flatMap(e => (e.type === 'evolved' ? [e.to] : [])))
      : f)),
    log: [...state.log, ...events],
  }
}

/** Parsed `key=value` pairs of a PokeAPI condition string ("relative_physical_stats=1, gender=2"). */
function detailOf(link: EvolutionLink): Record<string, string> {
  return Object.fromEntries((link.detail ?? '').split(',').map(p => p.trim().split('=')).filter(kv => kv.length === 2).map(([k, v]) => [k!.trim(), v!.trim()]))
}

/** Whether the link's stat/gender conditions hold for this pokemon (level and item are checked elsewhere). */
export function conditionsMet(mon: PokemonInstance, link: EvolutionLink): boolean {
  const d = detailOf(link)
  // relative_physical_stats (Tyrogue) is ignored: no IV/EV, so its branch is random by variant.
  if (d.gender === '1' && mon.gender !== 'female') return false
  if (d.gender === '2' && mon.gender !== 'male') return false
  return true
}

const genderReason = (link: EvolutionLink) => (detailOf(link).gender === '1' ? 'only female pokemon evolve this way' : 'only male pokemon evolve this way')

/**
 * The level evolution this pokemon takes now, or null (SPEC-delta-exp-gender §2).
 *  - gender=1 (female) / gender=2 (male) → the pokemon's gender (Combee, Burmy)
 * Several remaining links at once (Wurmple, Tyrogue) → picked by variant in equal shares.
 */
export function levelEvolution(mon: PokemonInstance, content: ContentPack): string | null {
  const open = content.species[mon.species]!.evolution.to.filter(l => l.trigger === 'level' && l.minLevel !== undefined && mon.level >= l.minLevel)
  const allowed = open.filter(l => conditionsMet(mon, l))
  if (allowed.length === 0) return null
  return allowed[Math.min(allowed.length - 1, Math.floor(mon.variant * allowed.length))]!.species
}

/** Adds exp (with the faction's region exp bonus unless `raw`, and the AI difficulty multiplier; neither when `final`), levels up and applies level evolutions. */
export function gainExp(state: GameState, factionId: FactionId, pokemonId: string, amount: number, content: ContentPack, raw = false, final = false): GameState {
  const faction = state.factions.find(f => f.id === factionId)!
  let mon = faction.pokemon.find(p => p.id === pokemonId)
  if (!mon || amount <= 0) return state
  const bonus = raw ? 0 : (content.balance.regions[factionId]?.expBonus ?? 0) + lineExpBonus(faction, mon.species, content)
  // SPEC-delta-playtest3 D1: AI pokemon gain exp × the difficulty's multiplier (battles, training, rare candy).
  const ai = faction.controller === 'ai' && !final ? content.balance.difficulty.aiExp[state.difficulty] : 1
  // `final`: the amount already includes every multiplier (E1 bench share of what the fighters got).
  const exp = mon.exp + Math.floor(final ? amount : amount * (1 + bonus) * ai)
  const events: GameEvent[] = []
  const level = levelForExp(content.species[mon.species]!.growthRate, exp)
  if (level > mon.level) {
    mon = changeForm({ ...mon, exp }, mon.species, level, content)
    events.push({ turn: state.turn, type: 'level-up', faction: factionId, pokemonId, level })
  } else {
    mon = { ...mon, exp }
  }
  const shed: string[] = []
  for (;;) {
    const into = levelEvolution(mon, content)
    if (!into) break
    events.push({ turn: state.turn, type: 'evolved', faction: factionId, pokemonId, from: mon.species, to: into })
    shed.push(...shedLinks(mon.species, content))
    mon = changeForm(mon, into, mon.level, content)
  }
  let s = updateMon(state, factionId, mon, events)
  for (const species of shed) s = shedPokemon(s, factionId, species, mon.level, content)
  return s
}

/** `other` links with the PokeAPI `shed` trigger (Nincada → Shedinja). */
function shedLinks(species: string, content: ContentPack): string[] {
  return content.species[species]!.evolution.to.filter(l => l.trigger === 'other' && l.detail?.startsWith('shed')).map(l => l.species)
}

/**
 * Original Shedinja rule: when Nincada evolves, an extra Shedinja appears at the same level if
 * the roster has room and a pokeball is spent; otherwise nothing (no roster-full event).
 */
function shedPokemon(state: GameState, factionId: FactionId, species: string, level: number, content: ContentPack): GameState {
  const f = state.factions.find(x => x.id === factionId)!
  if ((f.resources.pokeballs ?? 0) < 1 || rosterCount(f, content) >= rosterCap(f, content.balance)) return state
  const paid: GameState = { ...state, factions: state.factions.map(x => (x.id === factionId ? { ...x, resources: { ...x.resources, pokeballs: x.resources.pokeballs! - 1 } } : x)) }
  return addPokemon(paid, factionId, species, level, content).state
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
      if (!conditionsMet(mon, link)) return { reason: genderReason(link) }
      if (have(E.stoneResource) >= E.stoneCost) return { cost: { [E.stoneResource]: E.stoneCost } }
      if (have('pokedollar') >= stoneAlternativePrice(faction, content)) return { cost: { pokedollar: stoneAlternativePrice(faction, content) } }
      return { reason: 'needs an evolution stone or pokedollars for the alternative' }
    case 'trade': {
      if (buildingLevel(faction, 'exchange') === 0) return { reason: 'trade evolution needs the exchange building' }
      const price = Math.round(E.tradePokedollar * buildingEffect(faction, 'exchange', content))
      return have('pokedollar') >= price ? { cost: { pokedollar: price } } : { reason: 'not enough pokedollars' }
    }
    case 'other':
      if (link.detail?.startsWith('shed')) return { reason: 'appears when it evolves by level (needs room and a pokeball)' }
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

/** playtest-7 C4: how many rare candies this pokemon can take now (stock, and levels left to 100). */
export function rareCandyMax(state: GameState, factionId: FactionId, pokemonId: string, content: ContentPack): number {
  const f = state.factions.find(x => x.id === factionId)
  const mon = f?.pokemon.find(p => p.id === pokemonId)
  if (!f || !mon) return 0
  return Math.max(0, Math.min(f.resources[content.balance.roster.rareCandyResource] ?? 0, MAX_LEVEL - mon.level))
}

/** One candy: exactly the exp to the next level (no region bonus; the AI difficulty multiplier applies). */
function oneCandy(state: GameState, factionId: FactionId, pokemonId: string, content: ContentPack): GameState {
  const res = content.balance.roster.rareCandyResource
  const mon = state.factions.find(x => x.id === factionId)!.pokemon.find(p => p.id === pokemonId)!
  const need = expForLevel(content.species[mon.species]!.growthRate, mon.level + 1) - mon.exp
  const paid: GameState = {
    ...state,
    factions: state.factions.map(x => (x.id === factionId ? { ...x, resources: { ...x.resources, [res]: x.resources[res]! - 1 } } : x)),
  }
  return gainExp(paid, factionId, pokemonId, need, content, true)
}

/** N candies = N single uses in a row; stops (and spends no more) once the pokemon reaches 100. */
function candies(state: GameState, factionId: FactionId, pokemonId: string, count: number, content: ContentPack): GameState {
  let s = state
  for (let i = 0; i < count; i++) {
    const mon = s.factions.find(x => x.id === factionId)!.pokemon.find(p => p.id === pokemonId)
    if (!mon || mon.level >= MAX_LEVEL) break
    s = oneCandy(s, factionId, pokemonId, content)
  }
  return s
}

/** The level and species after `count` candies (pure; the UI preview). */
export function rareCandyPreview(state: GameState, factionId: FactionId, pokemonId: string, count: number, content: ContentPack): { level: number; species: string } {
  const mon = candies(state, factionId, pokemonId, count, content).factions.find(x => x.id === factionId)!.pokemon.find(p => p.id === pokemonId)!
  return { level: mon.level, species: mon.species }
}

/** One rare candy = exactly the exp to the next level (no region bonus). `count` (default 1) uses several at once. */
export const useRareCandy: CommandHandler<RareCandy> = {
  validate(state, cmd, content) {
    const f = state.factions.find(x => x.id === cmd.faction)!
    const mon = f.pokemon.find(p => p.id === cmd.pokemonId)
    if (!mon) return `unknown pokemon "${cmd.pokemonId}"`
    if (mon.level >= MAX_LEVEL) return 'already at max level'
    const count = cmd.count ?? 1
    if (!Number.isInteger(count) || count < 1) return 'rare candy count must be a whole number of at least 1'
    const stock = f.resources[content.balance.roster.rareCandyResource] ?? 0
    if (stock < 1) return 'no rare candy'
    if (stock < count) return 'not enough rare candy'
    if (mon.level + count > MAX_LEVEL) return 'that many candies would go above max level'
    return null
  },
  apply(state, cmd, content) {
    return candies(state, cmd.faction, cmd.pokemonId, cmd.count ?? 1, content)
  },
}
