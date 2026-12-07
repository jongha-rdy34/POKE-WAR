/**
 * Loading a save = structural check (core `deserialize`, zod) + semantic check
 * against the content pack and the game's invariants. Saves are untrusted input
 * (imports, hand-edited files), so a save that the game itself could never have
 * produced fails with a clear error instead of crashing later.
 */
import { restrictContent } from '../content/restrict.ts'
import { seaNeighbours } from './conquest/squads.ts'
import { replayProblem } from './battle/replay.ts'
import type { ContentPack } from '../content/load.ts'
import { deserialize, SaveError } from '../core/serialize.ts'
import type { Faction, GameState } from '../core/types.ts'
import { encounterGender, rosterCap, rosterCount, seededGender } from './roster/pokemon.ts'
import { expForLevel, MAX_LEVEL } from './roster/exp.ts'
import { maxHp } from './roster/stats.ts'
import { initialQuest } from './trainers/quests.ts'
import { squadCap } from './conquest/squads.ts'
import { trainingSlots } from './roster/training.ts'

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
    const e4 = league?.eliteFour.length ?? 0
    const beaten = f.league.eliteFourBeaten
    if (beaten.some(i => i >= e4) || new Set(beaten).size !== beaten.length) bad(`${at}: elite four members beaten [${beaten.join(', ')}] (league has ${e4})`)
    if (f.league.eliteFourCleared !== (e4 > 0 && beaten.length === e4)) bad(`${at}: elite four cleared flag does not match the members beaten`)
    if (f.league.champion && !f.league.eliteFourCleared) bad(`${at}: champion without clearing the elite four`)
    const ownIds = new Set(f.pokemon.map(p => p.id))
    if (f.training.length > trainingSlots(f, content)) bad(`${at}: ${f.training.length} pokemon in training exceed ${trainingSlots(f, content)} slots`)
    if (new Set(f.training).size !== f.training.length) bad(`${at}: a pokemon is in training twice`)
    if (Object.keys(f.trainingSince).length !== f.training.length || f.training.some(id => f.trainingSince[id] === undefined || f.trainingSince[id]! > state.turn)) bad(`${at}: training start turns do not match the pokemon in training`)
    for (const id of f.training) {
      if (!ownIds.has(id)) bad(`${at}: unknown pokemon "${id}" in training`)
      if (f.squads.some(q => q.pokemonIds.includes(id))) bad(`${at}: pokemon "${id}" is both in training and in a squad`)
    }
    for (const [node, species] of Object.entries(f.wanted)) {
      const table = new Set((content.encounters[node] ?? []).map(e => e.species))
      if (!content.nodeIndex[node]) bad(`${at}: wanted species at unknown node "${node}"`)
      if (species.length > content.balance.capture.wantedMax || new Set(species).size !== species.length) bad(`${at}: bad wanted list at "${node}"`)
      for (const sp of species) if (!table.has(sp)) bad(`${at}: wanted "${sp}" does not appear at "${node}"`)
    }
    if (rosterCount(f, content) > rosterCap(f, content.balance)) bad(`${at}: ${rosterCount(f, content)} pokemon exceed the roster cap ${rosterCap(f, content.balance)}`)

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
      const low = expForLevel(sp.growthRate, p.level)
      const high = p.level >= MAX_LEVEL ? Infinity : expForLevel(sp.growthRate, p.level + 1)
      if (p.exp < low || p.exp >= high) bad(`${pat}: exp ${p.exp} does not match level ${p.level}`)
      const rate = sp.genderRate
      if ((rate < 0) !== (p.gender === 'genderless') || (rate === 0 && p.gender === 'female') || (rate === 8 && p.gender === 'male')) {
        bad(`${pat}: gender ${p.gender} is impossible for ${p.species}`)
      }
      if (p.acquiredTurn > state.turn) bad(`${pat}: acquired in the future (turn ${p.acquiredTurn})`)
    }
  }
  // Squads (phase 4C): members owned, in one squad only, size cap, known nodes.
  for (const f of state.factions) {
    const inSquad = new Set<string>()
    for (const sq of f.squads) {
      const at = `faction "${f.id}" squad "${sq.id}"`
      if (sq.pokemonIds.length === 0 || sq.pokemonIds.length > content.balance.conquest.maxSquadSize) bad(`${at}: ${sq.pokemonIds.length} members`)
      if (!content.nodeIndex[sq.nodeId]) bad(`${at}: unknown node "${sq.nodeId}"`)
      if (sq.voyage && !content.nodeIndex[sq.voyage.to]) bad(`${at}: unknown voyage target "${sq.voyage.to}"`)
      // Codex #10 N6: a squad at sea left its port along a sea route (none joins two capitals, C7).
      else if (sq.voyage && !seaNeighbours(sq.nodeId, content).includes(sq.voyage.to)) bad(`${at}: no sea route from "${sq.nodeId}" to "${sq.voyage.to}"`)
      for (const id of sq.pokemonIds) {
        if (!f.pokemon.some(p => p.id === id)) bad(`${at}: unknown pokemon "${id}"`)
        if (inSquad.has(id)) bad(`${at}: pokemon "${id}" is in two squads`)
        inSquad.add(id)
      }
    }
    for (const sp of f.dex) if (!content.species[sp]) bad(`faction "${f.id}": unknown species "${sp}" in the dex`)
    if (new Set(f.dex).size !== f.dex.length) bad(`faction "${f.id}": duplicate dex entries`)
    for (const p of f.pokemon) if (!f.dex.includes(p.species)) bad(`faction "${f.id}": owned species "${p.species}" missing from the dex`)
    if (f.squads.length > content.balance.conquest.squadCap.champion) bad(`faction "${f.id}": ${f.squads.length} squads`)
  }
  // Rebels and uprisings (phase 5): known nodes and species, one force per node, node unowned.
  const rebelNodes = new Set<string>()
  for (const r of state.rebellions) {
    const at = `rebellion "${r.id}"`
    if (!content.nodeIndex[r.nodeId]) bad(`${at}: unknown node "${r.nodeId}"`)
    if (rebelNodes.has(r.nodeId)) bad(`${at}: two forces on node "${r.nodeId}"`)
    rebelNodes.add(r.nodeId)
    if (r.kind !== 'hideout' && state.nodes.find(n => n.id === r.nodeId)?.owner) bad(`${at}: node "${r.nodeId}" still has an owner`)
    if (r.against !== null && !factionIds.has(r.against)) bad(`${at}: unknown faction "${r.against}"`)
    if ((r.kind === 'rebels' || r.kind === 'hideout') && !content.rebels.some(g => g.id === r.group)) bad(`${at}: unknown rebel group "${r.group}"`)
    for (const u of r.units) if (!content.species[u.species]) bad(`${at}: unknown species "${u.species}"`)
    if (r.legend !== null && !content.species[r.legend]) bad(`${at}: unknown legend "${r.legend}"`)
  }
  // Legend registry (T6): known legendary species, claimed by a known faction, one owned copy at most.
  for (const [sp, owner] of Object.entries(state.legends)) {
    const s = content.species[sp]
    if (!s || !(s.isLegendary || s.isMythical)) bad(`legend registry: "${sp}" is not a legendary species`)
    if (!factionIds.has(owner)) bad(`legend registry: unknown faction "${owner}" for "${sp}"`)
  }
  const legendCopies = new Map<string, number>()
  for (const f of state.factions) for (const p of f.pokemon) {
    const s = content.species[p.species]
    if (s && (s.isLegendary || s.isMythical)) legendCopies.set(p.species, (legendCopies.get(p.species) ?? 0) + 1)
  }
  for (const [sp, n] of legendCopies) if (n > 1) bad(`legend "${sp}" exists ${n} times`)
  // Quests (phase 5C, Codex I4): the trainer's quest, and every passed step backed by evidence.
  for (const f of state.factions) {
    const expected = content.quests.find(x => x.trainer === f.trainerId)
    if (!f.quest) { if (expected) bad(`faction "${f.id}": quest "${expected.id}" missing`); continue }
    const q = content.quests.find(x => x.id === f.quest!.id)
    if (!q || q.trainer !== f.trainerId) { bad(`faction "${f.id}": quest "${f.quest.id}" does not belong to its trainer`); continue }
    const qp = f.quest
    const at = `faction "${f.id}" quest "${q.id}"`
    if (qp.step > q.steps.length || qp.done !== (qp.step >= q.steps.length)) bad(`${at}: step ${qp.step} is invalid`)
    const questBosses = new Set(q.steps.flatMap(st => (st.type === 'defeat-bosses' ? st.bosses : [])))
    const dropOf = (item: string) => content.bosses.find(x => x.drops === item)
    for (const b of qp.bossesDefeated) if (!questBosses.has(b)) bad(`${at}: boss "${b}" is not part of this quest`)
    if (new Set(qp.bossesDefeated).size !== qp.bossesDefeated.length) bad(`${at}: a boss is recorded twice`)
    for (const it of qp.items) {
      const from = dropOf(it)
      if (!from || !questBosses.has(from.id)) bad(`${at}: item "${it}" does not belong to this quest`)
      else if (!qp.bossesDefeated.includes(from.id)) bad(`${at}: item "${it}" held without beating ${from.id}`)
    }
    const hideoutStep = q.steps.find(st => st.type === 'forced-hideouts')
    for (const h of qp.hideouts) {
      if (!hideoutStep || hideoutStep.type !== 'forced-hideouts' || !hideoutStep.nodes.includes(h.target)) bad(`${at}: unknown hideout target "${h.target}"`)
      if (h.state === 'active' && !state.rebellions.some(r => r.kind === 'hideout' && r.nodeId === h.node && r.against === f.id)) bad(`${at}: active hideout at "${h.node}" has no force`)
    }
    // Evidence for every step already passed (irreversible facts only).
    q.steps.slice(0, Math.min(qp.step, q.steps.length)).forEach((st, i) => {
      const fail = (why: string) => bad(`${at}: step ${i + 1} (${st.type}) passed without ${why}`)
      switch (st.type) {
        case 'forced-hideouts': if (qp.hideouts.length !== st.nodes.length || qp.hideouts.some(h => h.state !== 'cleared')) fail('clearing every hideout'); break
        case 'elite-four-any': if (f.league.eliteFourBeaten.length < 1) fail('beating an elite four member'); break
        case 'elite-four-cleared': if (!f.league.eliteFourCleared) fail('clearing the elite four'); break
        case 'champion': if (!f.league.champion) fail('becoming champion'); break
        case 'research-lab': if ((f.buildings['research-lab'] ?? 0) < (content.balance.trainers[f.trainerId]?.questResearchLevel ?? 3)) fail('the research lab level'); break
        case 'defeat-bosses': if (!st.bosses.every(b => qp.bossesDefeated.includes(b))) fail('beating its bosses'); break
        case 'offer-item': if (qp.items.includes(st.item) || !qp.bossesDefeated.includes(dropOf(st.item)?.id ?? '')) fail(`having offered "${st.item}"`); break
      }
    })
    // A finished quest leaves its reward in the registry (or a substitute because another faction holds it).
    if (qp.done && q.reward !== undefined && state.legends[q.reward] === undefined) bad(`${at}: done but reward "${q.reward}" is not in the legend registry`)
  }
  for (const f of state.factions) {
    for (const region of Object.keys(f.stability)) if (!content.regions.some(x => x.id === region)) bad(`faction "${f.id}": stability for unknown region "${region}"`)
    if (f.stability[f.id] === undefined) bad(`faction "${f.id}": no stability for its home region`)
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

type Raw = Record<string, unknown>

/**
 * v5 → v6 (SPEC-delta-exp-gender §2): pokemon and open encounters get a gender, seeded the
 * same way new ones are. Unknown species are left for validation to report.
 */
function migrateV5(raw: Raw, content: ContentPack): Raw {
  const seed = typeof raw.seed === 'number' ? raw.seed : 0
  const known = (species: unknown): species is string => typeof species === 'string' && !!content.species[species]
  const factions = Array.isArray(raw.factions) ? raw.factions : []
  return {
    ...raw,
    schemaVersion: 6,
    factions: factions.map((f: Raw) => ({
      ...f,
      pokemon: (Array.isArray(f.pokemon) ? f.pokemon : []).map((p: Raw, i: number) => {
        const n = /^pk-(\d+)$/.exec(String(p.id))
        return known(p.species) ? { ...p, gender: seededGender(seed, n ? Number(n[1]) : i, p.species, content) } : p
      }),
    })),
    encounters: (Array.isArray(raw.encounters) ? raw.encounters : []).map((e: Raw) =>
      (known(e.species) ? { ...e, gender: encounterGender(seed, String(e.id), e.species, content) } : e)),
  }
}

/** v6 → v7 (phase 4C): squads, capital countdown, defeat flag and the game result. */
function migrateV6(raw: Raw): Raw {
  const factions = Array.isArray(raw.factions) ? raw.factions : []
  return {
    ...raw,
    schemaVersion: 7,
    factions: factions.map((f: Raw) => ({ ...f, squads: [], nextSquadId: 1, capitalLostTurn: null, defeated: false })),
    result: null,
  }
}

/** v7 → v8 (CX5): the 도감 starts as the species currently owned (earlier history is not known). */
function migrateV7(raw: Raw): Raw {
  const factions = Array.isArray(raw.factions) ? raw.factions : []
  return {
    ...raw,
    schemaVersion: 8,
    factions: factions.map((f: Raw) => {
      const species = (Array.isArray(f.pokemon) ? f.pokemon : []).map((p: Raw) => p.species).filter((x): x is string => typeof x === 'string')
      return { ...f, dex: [...new Set(species)].sort() }
    }),
  }
}

/** v8 → v9 (phase 5A): stability per held region (home at the start value, occupied at occupiedStart); no rebels. */
function migrateV8(raw: Raw, content: ContentPack): Raw {
  const factions = Array.isArray(raw.factions) ? raw.factions : []
  const nodes = Array.isArray(raw.nodes) ? raw.nodes as Raw[] : []
  return {
    ...raw,
    schemaVersion: 9,
    rebellions: [],
    factions: factions.map((f: Raw) => {
      const held = new Set(nodes.filter(n => n.owner === f.id).map(n => String(n.regionId)))
      held.add(String(f.id))
      const stability = Object.fromEntries([...held].sort().map(r => [r, r === f.id ? content.balance.economy.stability.start : content.balance.unrest.occupiedStart]))
      return { ...f, stability }
    }),
  }
}

/**
 * v9 → v10 (phase 5B): tension value rebuilt from the counters (per battle + per fainted, no
 * legend history), legend registry from the legendary pokemon each faction owns.
 */
function migrateV9(raw: Raw, content: ContentPack): Raw {
  const T = content.balance.battle.tension
  const t = (raw.tension ?? {}) as Raw
  const battles = typeof t.battles === 'number' ? t.battles : 0
  const fainted = typeof t.fainted === 'number' ? t.fainted : 0
  const legends: Record<string, string> = {}
  for (const f of (Array.isArray(raw.factions) ? raw.factions : []) as Raw[]) {
    for (const p of (Array.isArray(f.pokemon) ? f.pokemon : []) as Raw[]) {
      const sp = content.species[String(p.species)]
      if (sp && (sp.isLegendary || sp.isMythical) && legends[sp.id] === undefined) legends[sp.id] = String(f.id)
    }
  }
  return {
    ...raw,
    schemaVersion: 10,
    tension: { battles, fainted, value: Math.min(100, Math.round((battles * T.perBattle + fainted * T.perFainted) * 10) / 10) },
    legends,
  }
}

/** v10 → v11 (phase 5C): each faction starts its trainer's quest at step 0 (the engine catches up at month end). */
function migrateV10(raw: Raw, content: ContentPack): Raw {
  const factions = Array.isArray(raw.factions) ? raw.factions : []
  return { ...raw, schemaVersion: 11, factions: factions.map((f: Raw) => ({ ...f, quest: initialQuest(String(f.trainerId), content) })) }
}

/**
 * v11 → v12 (Codex I2): per-node hideout records replace the single "spawned" flag. Active
 * hideout forces become active records; if the event had happened and none remain, the
 * targets count as cleared.
 */
function migrateV11(raw: Raw, content: ContentPack): Raw {
  const factions = Array.isArray(raw.factions) ? raw.factions : []
  const forces = (Array.isArray(raw.rebellions) ? raw.rebellions : []) as Raw[]
  return {
    ...raw,
    schemaVersion: 12,
    factions: factions.map((f: Raw) => {
      const q = f.quest as Raw | null | undefined
      if (!q) return f
      const { hideoutsSpawned, ...rest } = q
      const step = content.quests.find(x => x.id === q.id)?.steps.find(st => st.type === 'forced-hideouts')
      const targets = step && step.type === 'forced-hideouts' ? step.nodes : []
      const active = forces.filter(r => r.kind === 'hideout' && r.against === f.id)
      const hideouts = hideoutsSpawned
        ? targets.map((target, i) => {
          const r = active[i]
          return r ? { target, node: String(r.nodeId), state: 'active' } : { target, node: null, state: 'cleared' }
        })
        : []
      return { ...f, quest: { ...rest, hideouts } }
    }),
  }
}

/**
 * v12 → v13 (SPEC-delta-playtest1 R4): the main party (본대, a position with no members of its own)
 * becomes a squad. A faction without any squad gets one at the old army node (or its home if that
 * node is lost) with its best pokemon (squads it already has can challenge gyms themselves).
 * Squads get `challengedTurn`, the league a per-gym/boss `tries` map.
 * Logged move-army commands are dropped; old challenge commands are marked squadId "army".
 */
function migrateV12(raw: Raw, content: ContentPack): Raw {
  const nodes = (Array.isArray(raw.nodes) ? raw.nodes : []) as Raw[]
  const max = content.balance.conquest.maxSquadSize
  const factions = (Array.isArray(raw.factions) ? raw.factions : []).map((f0: Raw) => {
    const { armyNodeId, armyMovedTurn: _moved, ...f } = f0
    const squads = (Array.isArray(f.squads) ? f.squads : []).map((q: Raw) => ({ ...q, challengedTurn: null }))
    const league = { ...(f.league as Raw), tries: {} }
    const out: Raw = { ...f, squads, league }
    const owned = (n: unknown) => nodes.some(x => x.id === n && x.owner === f.id)
    const taken = new Set(squads.flatMap((q: Raw) => (Array.isArray(q.pokemonIds) ? q.pokemonIds : [])))
    const free = (Array.isArray(f.pokemon) ? f.pokemon : []).filter((p: Raw) => !taken.has(p.id))
      .sort((a: Raw, b: Raw) => Number(b.level) - Number(a.level) || (String(a.id) < String(b.id) ? -1 : 1)).slice(0, max)
    const at = owned(armyNodeId) ? armyNodeId : owned(f.homeNodeId) ? f.homeNodeId : null
    if (free.length && at && squads.length === 0 && squadCap(out as unknown as Faction, content) > 0) {
      const n = Number(f.nextSquadId) || 1
      out.squads = [...squads, { id: `sq-${f.id}-${n}`, nodeId: at, pokemonIds: free.map((p: Raw) => p.id), movedTurn: null, challengedTurn: null, voyage: null }]
      out.nextSquadId = n + 1
    }
    return out
  })
  const log = (Array.isArray(raw.log) ? raw.log : []).flatMap((e: Raw) => {
    if (e.type !== 'command-accepted' && e.type !== 'command-rejected') return [e]
    const c = e.command as Raw
    if (c?.type === 'move-army') return []
    if (c?.type === 'challenge-gym' || c?.type === 'challenge-boss') return [{ ...e, command: { ...c, squadId: 'army' } }]
    return [e]
  })
  return { ...raw, schemaVersion: 13, factions, log }
}

/**
 * v13 → v14 (SPEC-delta-playtest2 L): elite four members are beaten one by one and stay beaten.
 * `eliteFourBest` (members beaten in one run, always the first ones) becomes the list of those
 * members (all four once cleared); `lastChallengeTurn` is gone (per-opponent `tries` instead).
 * Logged league runs become a challenge of the first member by squad "army".
 * Factions get an empty `wanted` map (playtest-2 W) and no training slots in use (T). Forces get `since` (playtest-2 U): the turn in their id (`up-<turn>-…`, `rb-<turn>-…`,
 * `hideout-…-<turn>`), else the save's turn.
 */
function migrateV13(raw: Raw, content: ContentPack): Raw {
  const factions = (Array.isArray(raw.factions) ? raw.factions : []).map((f: Raw) => {
    const { lastChallengeTurn: _last, eliteFourBest, ...league } = (f.league ?? {}) as Raw
    const size = content.leagues[String(f.id)]?.eliteFour.length ?? 0
    const count = league.eliteFourCleared === true ? size : Math.min(size, Math.max(0, Number(eliteFourBest) || 0))
    return { ...f, wanted: {}, training: [], league: { ...league, eliteFourBeaten: Array.from({ length: count }, (_, i) => i) } }
  })
  const log = (Array.isArray(raw.log) ? raw.log : []).map((e: Raw) => {
    const c = e.command as Raw | undefined
    return (e.type === 'command-accepted' || e.type === 'command-rejected') && c?.type === 'challenge-league'
      ? { ...e, command: { ...c, opponent: 0, squadId: 'army' } } : e
  })
  const turn = Number(raw.turn) || 0
  const rebellions = (Array.isArray(raw.rebellions) ? raw.rebellions : []).map((r: Raw) => {
    const id = String(r.id)
    const m = /^(?:up|rb)-(\d+)-/.exec(id) ?? /-(\d+)$/.exec(id)
    const since = m ? Math.min(turn, Number(m[1])) : turn
    return { ...r, since }
  })
  return { ...raw, schemaVersion: 14, factions, rebellions, log }
}

/**
 * v14 → v15 (SPEC-delta-playtest3 D1, D3): games get difficulty "normal"; pokemon already in
 * training count as assigned this turn (their catch-up starts now).
 */
function migrateV14(raw: Raw): Raw {
  const turn = Number(raw.turn) || 0
  const factions = (Array.isArray(raw.factions) ? raw.factions : []).map((f: Raw) => ({
    ...f,
    trainingSince: Object.fromEntries((Array.isArray(f.training) ? f.training : []).map((id: unknown) => [String(id), turn])),
  }))
  return { ...raw, schemaVersion: 15, difficulty: 'normal', factions }
}

/**
 * playtest-4 B1: repairs squad / training bookkeeping a save may have lost track of, instead of
 * refusing the save or leaving the roster stuck: squad members that are not owned or listed twice
 * (first squad keeps them), empty squads, training entries that are unknown, duplicated, in a squad
 * or beyond the slots, and training start turns that do not match. Each fix is described in `out`.
 */
export function repairRoster(raw: Raw, content: ContentPack, out: string[] = []): Raw {
  const turn = Number(raw.turn) || 0
  const T = content.balance.roster.training
  const factions = (Array.isArray(raw.factions) ? raw.factions : []).map((f: Raw) => {
    if (!Array.isArray(f.pokemon) || !Array.isArray(f.squads)) return f
    const owned = new Set(f.pokemon.map((p: Raw) => String(p.id)))
    const seen = new Set<string>()
    const squads = f.squads.map((q: Raw) => {
      const ids = (Array.isArray(q.pokemonIds) ? q.pokemonIds : []).map(String)
      const keep = ids.filter((id: string) => owned.has(id) && !seen.has(id) && (seen.add(id), true))
      if (keep.length !== ids.length) out.push(`${f.id}: 부대 ${q.id}의 잘못된 부대원 ${ids.length - keep.length}마리를 뺐습니다`)
      return { ...q, pokemonIds: keep }
    }).filter((q: Raw) => {
      if ((q.pokemonIds as string[]).length > 0) return true
      out.push(`${f.id}: 빈 부대 ${q.id}를 해산했습니다`)
      return false
    })
    const slots = Math.min(T.maxSlots, (Number((f.buildings as Raw | undefined)?.['training-ground']) || 0) * T.slotsPerLevel)
    const t0 = (Array.isArray(f.training) ? f.training : []).map(String)
    const training = [...new Set(t0)].filter(id => owned.has(id) && !seen.has(id)).slice(0, slots)
    if (training.length !== t0.length) out.push(`${f.id}: 훈련 배정 ${t0.length - training.length}건을 정리했습니다`)
    const since0 = (f.trainingSince && typeof f.trainingSince === 'object' ? f.trainingSince : {}) as Raw
    const trainingSince = Object.fromEntries(training.map(id => {
      const v = Number(since0[id])
      return [id, Number.isInteger(v) && v >= 0 && v <= turn ? v : turn]
    }))
    if (Object.keys(since0).length !== training.length || training.some(id => since0[id] !== trainingSince[id])) out.push(`${f.id}: 훈련 시작 턴을 맞췄습니다`)
    return { ...f, squads, training, trainingSince }
  })
  return { ...raw, factions }
}

/**
 * playtest-7: minor uprisings used to get a fractional level (top-6 level × 0.9, not rounded), which
 * the save format refuses. Such saves load with the levels rounded (1–100) and a note.
 */
function repairLevels(raw: Raw, out: string[]): Raw {
  let fixed = 0
  const rebellions = Array.isArray(raw.rebellions) ? (raw.rebellions as Raw[]).map(r => ({
    ...r,
    units: Array.isArray(r.units) ? (r.units as Raw[]).map(u => {
      if (typeof u.level !== 'number' || Number.isInteger(u.level)) return u
      fixed++
      return { ...u, level: Math.max(1, Math.min(100, Math.round(u.level))) }
    }) : r.units,
  })) : raw.rebellions
  if (fixed) out.push(`봉기 세력의 레벨 ${fixed}개를 정수로 고침`)
  return fixed ? { ...raw, rebellions } : raw
}

/** Codex #10 I1: replays the engine or the rules would refuse are dropped (the rest of the save loads). */
function repairReplays(state: GameState, content: ContentPack, out: string[]): GameState {
  let dropped = 0
  const log = state.log.map(e => {
    if (e.type !== 'invasion' || !e.replay || !replayProblem(e.replay, content)) return e
    dropped++
    const { replay: _bad, ...rest } = e
    return rest
  })
  if (!dropped) return state
  out.push(`손상된 전투 다시보기 ${dropped}개를 지움`)
  return { ...state, log }
}

/** Parses, migrates older saves and fully validates; throws SaveError listing every problem found. */
export function loadGame(json: string, fullContent: ContentPack, repairs: string[] = []): GameState {
  let text = json
  // Phase 14 N8: a save plays with the regions it was started with (three before Sinnoh).
  let content = fullContent
  try {
    let raw = JSON.parse(json) as Raw | null
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.factions)) content = restrictContent(fullContent, (raw.factions as Raw[]).map(f => String(f.id)))
      if (raw.schemaVersion === 5) raw = migrateV5(raw, content)
      if (raw.schemaVersion === 6) raw = migrateV6(raw)
      if (raw.schemaVersion === 7) raw = migrateV7(raw)
      if (raw.schemaVersion === 8) raw = migrateV8(raw, content)
      if (raw.schemaVersion === 9) raw = migrateV9(raw, content)
      if (raw.schemaVersion === 10) raw = migrateV10(raw, content)
      if (raw.schemaVersion === 11) raw = migrateV11(raw, content)
      if (raw.schemaVersion === 12) raw = migrateV12(raw, content)
      if (raw.schemaVersion === 13) raw = migrateV13(raw, content)
      if (raw.schemaVersion === 14) raw = migrateV14(raw)
      raw = repairRoster(raw, content, repairs)
      raw = repairLevels(raw, repairs)
      text = JSON.stringify(raw)
    }
  } catch {
    // deserialize reports invalid JSON
  }
  const state = repairReplays(deserialize(text), content, repairs)
  const issues = saveIssues(state, content)
  if (issues.length) throw new SaveError(`Save does not match the game content:\n${issues.map(i => `  - ${i}`).join('\n')}`)
  return state
}
