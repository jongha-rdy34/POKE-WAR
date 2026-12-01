/**
 * Loading a save = structural check (core `deserialize`, zod) + semantic check
 * against the content pack and the game's invariants. Saves are untrusted input
 * (imports, hand-edited files), so a save that the game itself could never have
 * produced fails with a clear error instead of crashing later.
 */
import type { ContentPack } from '../content/load.ts'
import { deserialize, SaveError } from '../core/serialize.ts'
import type { GameState } from '../core/types.ts'
import { rosterCap } from './roster/pokemon.ts'
import { maxHp } from './roster/stats.ts'

/** Every way the state contradicts the content pack or the game's invariants (empty = valid). */
export function saveIssues(state: GameState, content: ContentPack): string[] {
  const issues: string[] = []
  const bad = (msg: string) => issues.push(msg)
  const factionIds = new Set<string>()
  const trainerIds = new Set(content.trainers.map(t => t.id))
  const resourceIds = new Set(content.resources.map(r => r.id))
  const nodeLevelMax = content.balance.capture.nodeLevelCosts.length + 1

  if (typeof state.length === 'number' && state.turn > state.length) bad(`turn ${state.turn} is past the game length ${state.length}`)

  for (const f of state.factions) {
    if (factionIds.has(f.id)) bad(`duplicate faction "${f.id}"`)
    factionIds.add(f.id)
  }
  const players = state.factions.filter(f => f.controller === 'player')
  if (players.length !== 1) bad(`expected exactly one player faction, found ${players.length}`)

  const pokemonIds = new Set<string>()
  let maxPk = 0
  for (const f of state.factions) {
    const at = `faction "${f.id}"`
    if (!content.regions.some(r => r.id === f.id)) bad(`${at}: unknown region`)
    if (!trainerIds.has(f.trainerId)) bad(`${at}: unknown trainer "${f.trainerId}"`)
    if (!content.nodeIndex[f.homeNodeId]) bad(`${at}: unknown home node "${f.homeNodeId}"`)
    if (!content.nodeIndex[f.armyNodeId]) bad(`${at}: unknown army node "${f.armyNodeId}"`)
    if (f.starterSpecies !== null && !content.species[f.starterSpecies]) bad(`${at}: unknown starter species "${f.starterSpecies}"`)
    for (const k of Object.keys(f.resources)) if (!resourceIds.has(k)) bad(`${at}: unknown resource "${k}"`)
    for (const [k, level] of Object.entries(f.buildings)) {
      const def = content.balance.buildings[k]
      if (!def) bad(`${at}: unknown building "${k}"`)
      else if (level > def.costs.length) bad(`${at}: building "${k}" level ${level} is above max ${def.costs.length}`)
    }
    const league = content.leagues[f.id]
    const gymIds = new Set(league?.gyms.map(g => g.id) ?? [])
    for (const g of f.league.gymsBeaten) if (!gymIds.has(g)) bad(`${at}: unknown gym "${g}"`)
    if (new Set(f.league.gymsBeaten).size !== f.league.gymsBeaten.length) bad(`${at}: a gym is beaten twice`)
    if (f.badges > 8) bad(`${at}: ${f.badges} badges (max 8)`)
    if (f.league.eliteFourBest > 4) bad(`${at}: elite four progress ${f.league.eliteFourBest} (max 4)`)
    if (f.league.champion && !f.league.eliteFourCleared) bad(`${at}: champion without clearing the elite four`)
    if (f.pokemon.length > rosterCap(f, content.balance)) bad(`${at}: ${f.pokemon.length} pokemon exceed the roster cap ${rosterCap(f, content.balance)}`)

    for (const p of f.pokemon) {
      const pat = `${at} pokemon "${p.id}"`
      if (pokemonIds.has(p.id)) bad(`${pat}: duplicate pokemon id`)
      pokemonIds.add(p.id)
      const n = /^pk-(\d+)$/.exec(p.id)
      if (n) maxPk = Math.max(maxPk, Number(n[1]))
      const sp = content.species[p.species]
      if (!sp) { bad(`${pat}: unknown species "${p.species}"`); continue }
      const hpMax = maxHp(sp, p.level, content.balance)
      if (p.hp > hpMax) bad(`${pat}: hp ${p.hp} is above max ${hpMax}`)
      if (p.acquiredTurn > state.turn) bad(`${pat}: acquired in the future (turn ${p.acquiredTurn})`)
    }
  }
  if (state.nextPokemonId < maxPk + 1) bad(`nextPokemonId ${state.nextPokemonId} would reuse id pk-${maxPk}`)

  const expectedNodes = Object.keys(content.nodeIndex)
  const seen = new Set<string>()
  for (const n of state.nodes) {
    const ref = content.nodeIndex[n.id]
    if (seen.has(n.id)) bad(`duplicate node "${n.id}"`)
    seen.add(n.id)
    if (!ref) { bad(`unknown node "${n.id}"`); continue }
    if (ref.regionId !== n.regionId) bad(`node "${n.id}" is in region "${ref.regionId}", not "${n.regionId}"`)
    if (n.owner !== null && !factionIds.has(n.owner)) bad(`node "${n.id}" is owned by unknown faction "${n.owner}"`)
    if (n.level > nodeLevelMax) bad(`node "${n.id}" level ${n.level} is above max ${nodeLevelMax}`)
  }
  for (const id of expectedNodes) if (!seen.has(id)) bad(`node "${id}" is missing`)

  const encounterIds = new Set<string>()
  for (const e of state.encounters) {
    const at = `encounter "${e.id}"`
    if (encounterIds.has(e.id)) bad(`${at}: duplicate id`)
    encounterIds.add(e.id)
    if (!factionIds.has(e.faction)) bad(`${at}: unknown faction "${e.faction}"`)
    if (!content.nodeIndex[e.nodeId]) bad(`${at}: unknown node "${e.nodeId}"`)
    if (!content.species[e.species]) bad(`${at}: unknown species "${e.species}"`)
  }
  return issues
}

/** Parses and fully validates a save; throws SaveError listing every problem found. */
export function loadGame(json: string, content: ContentPack): GameState {
  const state = deserialize(json)
  const issues = saveIssues(state, content)
  if (issues.length) throw new SaveError(`Save does not match the game content:\n${issues.map(i => `  - ${i}`).join('\n')}`)
  return state
}
