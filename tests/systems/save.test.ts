import { describe, expect, it } from 'vitest'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../src/content/load.ts'
import { SaveError, serialize } from '../../src/core/serialize.ts'
import type { GameState } from '../../src/core/types.ts'
import { playAiTurn } from '../../src/ai/index.ts'
import { advanceMonth, issueCommand, newGame } from '../../src/systems/index.ts'
import { loadGame, saveIssues } from '../../src/systems/save.ts'

const pack = parseContentPack(readContentDir('content'))
const fresh = (): GameState => newGame({ seed: 11, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'bulbasaur' }, pack)
function played(): GameState {
  let s = fresh()
  for (let i = 0; i < 4; i++) {
    for (const e of s.encounters.filter(x => x.faction === 'kanto')) s = issueCommand(s, { type: 'attempt-capture', faction: 'kanto', encounterId: e.id }, pack)
    s = advanceMonth(s, pack)
  }
  return s
}
const kanto = (s: GameState) => s.factions.find(f => f.id === 'kanto')!
const edit = (s: GameState, f: (raw: GameState) => void): string => {
  const raw = JSON.parse(serialize(s)) as GameState
  f(raw)
  return JSON.stringify(raw)
}
const loadErr = (json: string): string => {
  try { loadGame(json, pack) } catch (e) { expect(e).toBeInstanceOf(SaveError); return (e as Error).message }
  throw new Error('expected the save to be rejected')
}

describe('loadGame (review I2: semantic save validation)', () => {
  it('accepts saves the game produced and round-trips them', () => {
    for (const s of [fresh(), played()]) {
      expect(saveIssues(s, pack)).toEqual([])
      expect(loadGame(serialize(s), pack)).toEqual(s)
    }
  })

  it('rejects unknown species, nodes, trainers, buildings and resources', () => {
    const s = played()
    expect(loadErr(edit(s, r => { kanto(r).pokemon[0]!.species = 'missingno' }))).toMatch(/unknown species "missingno"/)
    expect(loadErr(edit(s, r => { kanto(r).homeNodeId = 'atlantis' }))).toMatch(/unknown home node/)
    expect(loadErr(edit(s, r => { kanto(r).trainerId = 'nobody' }))).toMatch(/unknown trainer/)
    expect(loadErr(edit(s, r => { kanto(r).buildings = { casino: 1 } }))).toMatch(/unknown building "casino"/)
    expect(loadErr(edit(s, r => { kanto(r).buildings = { 'berry-farm': 99 } }))).toMatch(/above max/)
    expect(loadErr(edit(s, r => { kanto(r).resources.gold = 5 }))).toMatch(/unknown resource "gold"/)
    expect(loadErr(edit(s, r => { kanto(r).league.gymsBeaten = ['nowhere-gym'] }))).toMatch(/unknown gym/)
  })

  it('rejects a save without exactly one player faction', () => {
    expect(loadErr(edit(fresh(), r => { for (const f of r.factions) f.controller = 'ai' }))).toMatch(/exactly one player/)
    expect(loadErr(edit(fresh(), r => { for (const f of r.factions) f.controller = 'player' }))).toMatch(/exactly one player/)
    expect(loadErr(edit(fresh(), r => { r.factions.push({ ...r.factions[0]!, controller: 'ai' }) }))).toMatch(/duplicate faction/)
  })

  it('rejects duplicate pokemon ids and a nextPokemonId that would reuse an id', () => {
    const s = played()
    expect(loadErr(edit(s, r => { kanto(r).pokemon.push({ ...kanto(r).pokemon[0]! }) }))).toMatch(/duplicate pokemon id/)
    expect(loadErr(edit(s, r => { r.nextPokemonId = 1 }))).toMatch(/nextPokemonId/)
  })

  it('rejects impossible pokemon values', () => {
    const s = played()
    expect(loadErr(edit(s, r => { kanto(r).pokemon[0]!.hp = 9999 }))).toMatch(/hp 9999 is above max/)
    expect(loadErr(edit(s, r => { kanto(r).pokemon[0]!.hp = -1 }))).toMatch(/hp/)
    expect(loadErr(edit(s, r => { kanto(r).pokemon[0]!.acquiredTurn = 999 }))).toMatch(/future/)
    expect(loadErr(edit(s, r => { const f = kanto(r); f.pokemon = Array.from({ length: 200 }, (_, i) => ({ ...f.pokemon[0]!, id: `x-${i}` })) }))).toMatch(/roster cap/)
  })

  it('rejects negative or non-finite resources (JSON 1e999 parses as Infinity)', () => {
    const s = fresh()
    expect(loadErr(edit(s, r => { kanto(r).resources.pokedollar = -5 }))).toMatch(/pokedollar/)
    const inf = serialize(s).replace(/"pokedollar":\d+/, '"pokedollar":1e999')
    expect(inf).toContain('1e999')
    expect(loadErr(inf)).toMatch(/pokedollar/)
  })

  it('rejects absurdly large numbers (CX3: 1e308 used to pass)', () => {
    const s = played()
    expect(loadErr(edit(s, r => { kanto(r).resources.pokedollar = 1e308 }))).toMatch(/pokedollar/)
    expect(loadErr(edit(s, r => { kanto(r).resources.berries = 1e9 + 1 }))).toMatch(/berries/)
    expect(loadErr(edit(s, r => { kanto(r).pokemon[0]!.exp = 1e308 }))).toMatch(/exp/)
    expect(loadErr(edit(s, r => { r.nextPokemonId = 1e15 }))).toMatch(/nextPokemonId/)
    expect(loadErr(edit(s, r => { r.turn = 1e12 }))).toMatch(/turn/)
    expect(loadErr(edit(s, r => { r.tension.battles = 1e300 }))).toMatch(/battles/)
    expect(loadErr(edit(s, r => { kanto(r).buildings = { 'berry-farm': 1e9 } }))).toMatch(/berry-farm/)
    // A large but plausible amount still loads.
    expect(() => loadGame(edit(s, r => { kanto(r).resources.pokedollar = 999_999_999 }), pack)).not.toThrow()
  })

  it('rejects exp that does not match the level', () => {
    const s = played()
    expect(loadErr(edit(s, r => { kanto(r).pokemon[0]!.exp = 0; kanto(r).pokemon[0]!.level = 50 }))).toMatch(/does not match level 50/)
  })

  it('rejects broken map and encounter references', () => {
    const s = fresh()
    expect(loadErr(edit(s, r => { r.nodes[0]!.owner = 'team-rocket' }))).toMatch(/unknown faction "team-rocket"/)
    expect(loadErr(edit(s, r => { r.nodes[0]!.regionId = r.nodes[0]!.regionId === 'kanto' ? 'johto' : 'kanto' }))).toMatch(/is in region/)
    expect(loadErr(edit(s, r => { r.nodes[0]!.level = 9 }))).toMatch(/level 9 is above max/)
    expect(loadErr(edit(s, r => { r.nodes.pop() }))).toMatch(/is missing/)
    expect(loadErr(edit(s, r => { r.nodes.push({ ...r.nodes[0]! }) }))).toMatch(/duplicate node/)
    expect(s.encounters.length).toBeGreaterThan(0)
    expect(loadErr(edit(s, r => { r.encounters[0]!.species = 'missingno' }))).toMatch(/encounter .* unknown species/)
    expect(loadErr(edit(s, r => { r.encounters[0]!.nodeId = 'atlantis' }))).toMatch(/encounter .* unknown node/)
    expect(loadErr(edit(s, r => { r.encounters.push({ ...r.encounters[0]! }) }))).toMatch(/duplicate id/)
  })

  it('rejects league state that cannot happen and a turn past the end', () => {
    const s = fresh()
    expect(loadErr(edit(s, r => { kanto(r).league.champion = true }))).toMatch(/champion without/)
    expect(loadErr(edit(s, r => { kanto(r).badges = 9 }))).toMatch(/badges/)
    expect(loadErr(edit(s, r => { r.turn = 40 }))).toMatch(/past the game length/)
  })

  it('save mid-game → load → continue equals an uninterrupted game (real systems, RNG consumed)', () => {
    const month = (s: GameState) => advanceMonth(playAiTurn(s, pack, { mockBattles: 1 }), pack)
    const months = (s: GameState, n: number) => { for (let i = 0; i < n; i++) s = month(s); return s }
    const half = months(fresh(), 3)
    expect(half.rng).not.toEqual(fresh().rng)
    expect(half.log.some(e => e.type === 'battle-resolved')).toBe(true)
    const resumed = months(loadGame(serialize(half), pack), 3)
    expect(resumed).toEqual(months(fresh(), 6))
  })

  it('rejects a gender the species cannot have', () => {
    const s = played()
    expect(loadErr(edit(s, r => { const p = kanto(r).pokemon[0]!; p.species = 'magnemite'; p.gender = 'male'; p.hp = 1 }))).toMatch(/gender male is impossible/)
  })

  it('migrates a v5 save: pokemon and encounters get their seeded gender', () => {
    const s = played()
    const v5 = edit(s, r => {
      (r as { schemaVersion: number }).schemaVersion = 5
      for (const f of r.factions) for (const p of f.pokemon) delete (p as Partial<typeof p>).gender
      for (const e of r.encounters) delete (e as Partial<typeof e>).gender
    })
    const migrated = loadGame(v5, pack)
    // Captured pokemon got their encounter's gender, which a v5 save no longer knows: only the
    // rest must match, and the filled genders must be valid and deterministic.
    // Stability history is not in a v5 save either: it restarts from the default values. A v5 save
    // has no squads; v12 → v13 forms one where the main party stood (R4).
    const strip = (g: GameState) => ({ ...g, factions: g.factions.map(f => ({ ...f, stability: {}, squads: [], nextSquadId: 0, pokemon: f.pokemon.map(p => ({ ...p, gender: null })) })) })
    expect(strip(migrated)).toEqual(strip(s))
    expect(migrated.encounters).toEqual(s.encounters)
    expect(saveIssues(migrated, pack)).toEqual([])
    for (const f of migrated.factions) expect(f.squads.length).toBeGreaterThan(0)
    expect(loadGame(v5, pack)).toEqual(migrated)
  })

  it('lists every problem at once', () => {
    const msg = loadErr(edit(played(), r => { kanto(r).pokemon[0]!.species = 'missingno'; kanto(r).trainerId = 'nobody' }))
    expect(msg).toMatch(/missingno/)
    expect(msg).toMatch(/nobody/)
  })
})

describe('Codex #10 N6: a voyage must follow a sea route from its port', () => {
  it('a voyage between two nodes with no sea link is refused', () => {
    const s = fresh()
    const json = edit(s, raw => {
      const f = raw.factions.find(x => x.id === 'johto')!
      f.squads[0] = { ...f.squads[0]!, nodeId: 'goldenrod-city', voyage: { to: 'saffron-city', arriveTurn: 1, tactic: 'aggressive', units: [] } }
    })
    expect(loadErr(json)).toMatch(/no sea route/)
  })
})
