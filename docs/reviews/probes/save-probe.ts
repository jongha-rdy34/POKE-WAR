import { playAiTurn } from '../../../src/ai/index.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { deserialize, serialize } from '../../../src/core/serialize.ts'
import { advanceMonth, newGame, issueCommand } from '../../../src/systems/index.ts'
import { expForLevel } from '../../../src/systems/roster/exp.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import { randomSetup, speciesPool } from '../../../src/systems/battle/sample.ts'
import { createRng } from '../../../src/core/rng.ts'

const content = parseContentPack(readContentDir('content'))
const opts = { seed: 9, playerRegion: 'kanto', playerTrainer: content.trainers.find(t => t.region === 'kanto')!.id, gender: 'male' as const, length: 36 as const }
const tr = content.trainers.find(t => t.id === opts.playerTrainer)!
const start = newGame({ ...opts, ...(tr.starters.choice.length ? { starterChoice: tr.starters.choice[0] } : {}) }, content)
const ai = { mockBattles: 2, mockEnemyLevel: (t: number, l: number) => l + 3 }
const run = (s: any, n: number) => { for (let i = 0; i < n; i++) s = advanceMonth(playAiTurn(s, content, ai), content); return s }
// 1. full-system round trip
const a = run(start, 12)
const straight = run(a, 12)
const resumed = run(deserialize(serialize(a)), 12)
console.log('1 full round trip equal:', serialize(straight) === serialize(resumed), 'log len', straight.log.length, 'save KB', (serialize(straight).length / 1024).toFixed(0))
// save growth for 36 months
const t0 = performance.now(); const full = run(start, 36); console.log('36 months ms', (performance.now() - t0).toFixed(0), 'save KB', (serialize(full).length / 1024).toFixed(0), 'log', full.log.length)

// 2. exp curve float vs exact integer
const exact: Record<string, (n: number) => number> = {
  fast: n => Math.floor(4 * n ** 3 / 5), medium: n => n ** 3,
  'medium-slow': n => Math.floor((6 * n ** 3) / 5) - 15 * n ** 2 + 100 * n - 140, slow: n => Math.floor(5 * n ** 3 / 4),
}
let mism = 0
for (const g of Object.keys(exact)) for (let n = 2; n <= 100; n++) if (expForLevel(g as any, n) !== exact[g]!(n)) { mism++; if (mism < 6) console.log('2 exp mismatch', g, n, expForLevel(g as any, n), exact[g]!(n)) }
console.log('2 exp mismatches', mism)

// 3. malicious saves
const base = JSON.parse(serialize(start))
const tryLoad = (label: string, mut: (x: any) => void, after?: (s: any) => void) => {
  const x = structuredClone(base); mut(x)
  try { const s = deserialize(JSON.stringify(x)); try { after ? after(s) : run(s, 1); console.log('3', label, '→ accepted, ran OK') } catch (e: any) { console.log('3', label, '→ accepted, then crash:', e.constructor.name, e.message.slice(0, 80)) } }
  catch (e: any) { console.log('3', label, '→ rejected:', e.message.split('\n')[0].slice(0, 80)) }
}
tryLoad('unknown species', x => { x.factions[0].pokemon[0].species = 'missingno' })
tryLoad('hp 99999', x => { x.factions[0].pokemon[0].hp = 99999 }, s => console.log('   hp after load', s.factions[0].pokemon[0].hp))
tryLoad('no player faction', x => { x.factions.forEach((f: any) => f.controller = 'ai') }, s => { if (!s.factions.find((f: any) => f.controller === 'player')) throw new Error('UI find(...)! would be undefined') })
tryLoad('dup pokemon id', x => { x.factions[0].pokemon.push({ ...x.factions[0].pokemon[0] }) }, s => console.log('   dup ids', s.factions[0].pokemon.map((p: any) => p.id).join(',')))
tryLoad('nextPokemonId=1 (collide)', x => { x.nextPokemonId = 1 }, s => console.log('   next', s.nextPokemonId))
tryLoad('exp/level mismatch', x => { x.factions[0].pokemon[0].level = 100; x.factions[0].pokemon[0].exp = 0 }, s => {})
tryLoad('resources __proto__', x => { x.factions[0].resources = JSON.parse('{"__proto__":{"polluted":1},"pokedollar":5}') }, s => console.log('   proto keys', Object.keys(s.factions[0].resources), 'polluted?', (s.factions[0].resources as any).polluted, ({} as any).polluted))
tryLoad('turn > length but playing', x => { x.turn = 500 }, s => {})
tryLoad('unknown node owner', x => { x.nodes[0].owner = 'atlantis' }, s => {})
tryLoad('huge resources 1e308', x => { x.factions[0].resources.pokedollar = 1e308 }, s => {})
tryLoad('unknown building', x => { x.factions[0].buildings = { 'nuke': 3 } })
tryLoad('homeNode unknown', x => { x.factions[0].homeNodeId = 'nowhere' })

// 4. battle determinism through JSON
const pool = speciesPool(content, 'any')
const r = randomSetup(createRng(5), content, 'war', pool, pool)
const l1 = simulateBattle(r.setup, r.rng, content).log
const l2 = simulateBattle(JSON.parse(JSON.stringify(r.setup)), JSON.parse(JSON.stringify(r.rng)), content).log
console.log('4 battle deterministic', JSON.stringify(l1) === JSON.stringify(l2))
