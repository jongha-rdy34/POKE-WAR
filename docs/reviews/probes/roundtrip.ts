import { playAiTurn } from '../../../src/ai/index.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { deserialize, serialize } from '../../../src/core/serialize.ts'
import { advanceMonth, newGame } from '../../../src/systems/index.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
const content = parseContentPack(readContentDir('content'))
const tr = content.trainers.find(t => t.region === 'kanto')!
const start = newGame({ seed: 9, playerRegion: 'kanto', playerTrainer: tr.id, gender: 'male', length: 36, ...(tr.starters.choice.length ? { starterChoice: tr.starters.choice[0] } : {}) }, content)
const ai = { mockBattles: Number(process.argv[2] ?? 2), mockEnemyLevel: (t: number, l: number) => l + 3 }
const step = (s: any) => advanceMonth(playAiTurn(s, content, ai), content)
const a = start
const rt = deserialize(serialize(a))
console.log('immediate rt equal', serialize(rt) === serialize(a))
// key order diff?
const k1 = JSON.stringify(Object.keys(a)), k2 = JSON.stringify(Object.keys(rt)); console.log(k1); console.log(k2)
const s1 = step(a), s2 = step(rt)
console.log('after 1 month equal', serialize(s1) === serialize(s2))
const j1 = JSON.parse(serialize(s1)), j2 = JSON.parse(serialize(s2))
for (const k of Object.keys(j1)) if (JSON.stringify(j1[k]) !== JSON.stringify(j2[k])) console.log('diff field', k, JSON.stringify(j1[k]).slice(0, 200), '\n vs', JSON.stringify(j2[k]).slice(0, 200))
import { isDeepStrictEqual } from 'node:util'
let x: any = start, y: any = deserialize(serialize(start))
for (let i = 0; i < 24; i++) { x = step(x); y = step(i === 11 ? deserialize(serialize(y)) : y) }
console.log('24 months with mid reload deep-equal:', isDeepStrictEqual(x, y), 'turn', x.turn, 'mons', x.factions.map((f: any) => f.pokemon.length))
