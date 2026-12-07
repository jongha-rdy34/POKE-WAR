/**
 * Phase 13 리뷰 프로브 — 13A 규칙·데이터(C1·C2·C3·C7)와 C4 이상한 사탕.
 *   node docs/reviews/probes/phase13-rules.ts
 */
import { readFileSync } from 'node:fs'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { GameState } from '../../../src/core/types.ts'
import { nodeLevelCost, stoneAlternativePrice } from '../../../src/systems/economy/buildings.ts'
import { advanceMonth, issueCommand, newGame } from '../../../src/systems/index.ts'
import { generateEncounters } from '../../../src/systems/roster/capture.ts'
import { rareCandyPreview } from '../../../src/systems/roster/evolution.ts'
import { makePokemon } from '../../../src/systems/roster/pokemon.ts'
import { loadGame } from '../../../src/systems/save.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'

const raw = readContentDir('content')
const pack = parseContentPack(raw)
const gifts = JSON.parse(readFileSync('content/gift-encounters.json', 'utf8')) as { nodes: Record<string, { species: string; minLevel: number; maxLevel: number }[]> }

// ── C7
{
  const caps = new Set(Object.values(pack.capitals))
  const direct = [...pack.connections, ...pack.regions.flatMap(r => r.edges)].filter(e => caps.has(e.from) && caps.has(e.to))
  const bad = (conn: unknown[]) => { try { parseContentPack({ ...raw, connections: conn }); return 'accepted' } catch (e) { return /two capitals/.test(String(e)) ? 'refused' : 'refused (other reason)' } }
  const viaRegion = structuredClone(raw) as typeof raw & { regions: { id: string; edges: { from: string; to: string }[] }[] }
  viaRegion.regions[0]!.edges.push({ from: pack.capitals[viaRegion.regions[0]!.id]!, to: pack.capitals[viaRegion.regions[1]!.id]! })
  let regionEdge: string; try { parseContentPack(viaRegion); regionEdge = 'accepted' } catch (e) { regionEdge = String(e).match(/must not join two capitals|unknown node[^\n]*/)?.[0] ?? 'refused' }
  console.log(`C7) shipped capital–capital links ${direct.length}; added cross-region link: ${bad([...(raw.connections as unknown[]), { from: 'saffron-city', to: 'goldenrod-city', kind: 'land' }])}; added sea link between capitals: ${bad([...(raw.connections as unknown[]), { from: 'saffron-city', to: 'goldenrod-city', kind: 'sea' }])}; capital edge inside a region file: ${regionEdge}`)
  // 옛 세이브: 삭제된 육로 위의 "이동 중" 상태는 육로에 없다(한 달 안에 끝남). 바닷길 voyage가 삭제 경로를 흉내 내면?
  const s7 = JSON.parse(readFileSync('docs/bugs/playtest7-kanto-y3m7.json', 'utf8'))
  const repairs: string[] = []
  const loaded = loadGame(JSON.stringify(s7), pack, repairs)
  const fractional = (s7.rebellions as { units: { level: number }[] }[]).flatMap(r => r.units).filter(u => !Number.isInteger(u.level)).length
  console.log(`C7) playtest-7 save: fractional uprising levels ${fractional} → repairs ${JSON.stringify(repairs)}; all integer after load: ${loaded.rebellions.flatMap(r => r.units).every(u => Number.isInteger(u.level))}`)
  const johto = s7.factions.find((f: { id: string }) => f.id === 'johto')
  const q = johto.squads.find((x: { pokemonIds: string[] }) => x.pokemonIds.length > 0)
  q.nodeId = 'goldenrod-city'; q.voyage = { to: 'saffron-city', arriveTurn: s7.turn + 1, tactic: 'aggressive', units: [] }
  s7.status = 'playing'; s7.result = null; for (const f of s7.factions) f.defeated = false
  let voyage: string
  try { const st = loadGame(JSON.stringify(s7), pack); voyage = `loads (goldenrod-city is ${pack.nodeIndex['goldenrod-city']!.node.port ? '' : 'not '}a port; no sea link checked)`; advanceMonth(st, pack) } catch (e) { voyage = `rejected: ${String(e).split('\n')[1] ?? String(e)}` }
  console.log(`C7) save with a voyage goldenrod→saffron (the removed route): ${voyage}`)
}

// ── C1
{
  const all = new Map<string, string[]>()
  for (const [node, t] of Object.entries(pack.encounters)) for (const e of t) all.set(e.species, [...(all.get(e.species) ?? []), node])
  const starters = ['bulbasaur', 'charmander', 'squirtle', 'chikorita', 'cyndaquil', 'totodile', 'treecko', 'torchic', 'mudkip']
  const babies = Object.values(pack.species).filter(s => s.isBaby).map(s => s.id)
  const babyList = babies.length ? babies : ['pichu', 'cleffa', 'igglybuff', 'togepi', 'tyrogue', 'smoochum', 'elekid', 'magby', 'azurill', 'wynaut']
  console.log(`C1) starters in the wild: ${starters.filter(s => all.has(s)).join(', ') || 'none'}; babies in the wild: ${babyList.filter(s => all.has(s)).map(s => `${s}@${all.get(s)!.join('/')}`).join(', ') || 'none'} (baby list from ${babies.length ? 'species.isBaby' : 'a fixed list'})`)
  console.log(`C1) feebas ${all.get('feebas')?.join('/') ?? '-'}, murkrow ${all.get('murkrow')?.join('/') ?? '-'}, houndour ${all.get('houndour')?.join('/') ?? '-'}`)
  // 선물 포켓몬의 실제 조우 레벨: 메탕(원작 Lv5)을 원티드로 두고 이끼시티에서 뽑는다.
  const s0 = newGame({ seed: 3, playerRegion: 'hoenn', playerTrainer: 'brendan', gender: 'male', length: 36, starterChoice: 'treecko' }, pack)
  const node = 'mossdeep-city'
  let s: GameState = { ...s0, nodes: s0.nodes.map(n => (n.id === node ? { ...n, owner: 'hoenn', level: 5 } : n)), factions: s0.factions.map(f => (f.id === 'hoenn' ? { ...f, homeNodeId: node, pokemon: f.pokemon.map(p => ({ ...p, level: 40 })) } : f)) }
  s = issueCommand(s, { type: 'set-wanted', faction: 'hoenn', nodeId: node, species: ['beldum'] }, pack)
  const seen: string[] = []
  for (let i = 0; i < 400 && seen.length < 8; i++) {
    s = { ...generateEncounters(s, pack, i), turn: s.turn }
    for (const e of s.encounters) if (e.faction === 'hoenn' && e.nodeId === node && ['beldum', 'metang', 'metagross'].includes(e.species)) seen.push(`${e.species} Lv${e.level}${e.guaranteed ? '(event)' : ''}`)
  }
  const g = gifts.nodes[node]!.find(x => x.species === 'beldum')!
  console.log(`C1) gift beldum: table level ${g.minLevel}–${g.maxLevel}; encounters drawn at mossdeep with a Lv40 team: ${seen.join(', ')}`)
}

// ── C2
{
  const s0 = newGame({ seed: 5, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
  const home = s0.factions.find(f => f.id === 'kanto')!.homeNodeId
  const table = pack.encounters[home]!
  const rare = [...table].sort((a, b) => a.weight - b.weight)[0]!.species
  let s = issueCommand(s0, { type: 'set-wanted', faction: 'kanto', nodeId: home, species: [rare] }, pack)
  let events = 0, wantedEvents = 0, plain = 0, plainWanted = 0
  for (let i = 0; i < 600; i++) {
    s = { ...generateEncounters(s, pack, i), turn: s.turn }
    for (const e of s.encounters.filter(x => x.faction === 'kanto')) {
      if (e.guaranteed) { events++; if (e.species === rare || pack.species[e.species]!.evolution.from === rare) wantedEvents++ }
      else if (e.nodeId === home) { plain++; if (e.species === rare || pack.species[e.species]!.evolution.from === rare) plainWanted++ }
    }
  }
  const share = table.find(e => e.species === rare)!.weight / table.reduce((a, e) => a + e.weight, 0)
  console.log(`C2) wanted "${rare}" (table ${(share * 100).toFixed(2)}%, ×${pack.balance.capture.wantedWeight} → expect ≈${((share * 5) / (1 + share * 4) * 100).toFixed(2)}%): ordinary encounters at the node ${(plainWanted / plain * 100).toFixed(2)}% (${plain}); random events ${events}, wanted ${wantedEvents}`)
  const ai = s0.factions.filter(f => f.controller === 'ai').map(f => `${f.id} wanted ${Object.keys(f.wanted).length}`)
  console.log(`C2) AI factions set no wanted species: ${ai.join(', ')} (src/ai has no set-wanted)`)
}

// ── C3
{
  const s0 = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
  const row = (id: string) => [0, 1, 2, 3, 4, 5].map(l => {
    const f = { ...s0.factions.find(x => x.id === id)!, buildings: { 'research-lab': l } }
    return `Lv${l}: stone ${stoneAlternativePrice(f, pack)}₽ node ${[1, 2].map(n => nodeLevelCost(f, n, pack)?.pokedollar).join('/')}`
  }).join(' · ')
  console.log(`C3) kanto ${row('kanto')}`)
  console.log(`C3) hoenn ${row('hoenn')}`)
}

// ── C4
{
  const s0 = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
  const candy = pack.balance.roster.rareCandyResource
  const mon = makePokemon('pk-x', 'charmander', 14, pack)
  const base: GameState = { ...s0, factions: s0.factions.map(f => (f.id === 'kanto' ? { ...f, pokemon: [...f.pokemon, mon], resources: { ...f.resources, [candy]: 10 } } : f)) }
  const many = issueCommand(base, { type: 'use-rare-candy', faction: 'kanto', pokemonId: 'pk-x', count: 5 }, pack)
  let one = base
  for (let i = 0; i < 5; i++) one = issueCommand(one, { type: 'use-rare-candy', faction: 'kanto', pokemonId: 'pk-x' }, pack)
  const strip = (s: GameState) => serialize({ ...s, log: s.log.filter(e => e.type !== 'command-accepted') })
  const after = many.factions.find(f => f.id === 'kanto')!.pokemon.find(p => p.id === 'pk-x')!
  const pv = rareCandyPreview(base, 'kanto', 'pk-x', 5, pack)
  const rej = (count: number, have = 10, level = 14) => {
    const b = { ...base, factions: base.factions.map(f => (f.id === 'kanto' ? { ...f, resources: { ...f.resources, [candy]: have }, pokemon: f.pokemon.map(p => (p.id === 'pk-x' ? makePokemon('pk-x', 'charmander', level, pack) : p)) } : f)) }
    const e = issueCommand(b, { type: 'use-rare-candy', faction: 'kanto', pokemonId: 'pk-x', count }, pack).log.at(-1)!
    return e.type === 'command-rejected' ? `rejected (${e.reason})` : 'accepted'
  }
  console.log(`C4) 5 candies on charmander Lv14: one command ≡ five commands (log aside) ${strip(many) === strip(one)}; result ${after.species} Lv${after.level}; preview ${pv.species} Lv${pv.level}; candies left ${many.factions.find(f => f.id === 'kanto')!.resources[candy]}`)
  console.log(`C4) count 11 with 10: ${rej(11)}; count 3 at Lv98: ${rej(3, 10, 98)}; count 0: ${rej(0)}; count 2.5: ${rej(2.5)}`)
}
