/**
 * Phase 13 리뷰 프로브 — C6 결정적 전투 다시보기.
 *   node docs/reviews/probes/phase13-replay.ts [out.json]
 * 1) AI끼리 36개월 × 시드 5개를 돌려, 세이브에 남은 invasion.replay를 다시 시뮬레이션해 기록된 승패와 비교한다.
 * 2) 세이브 JSON 왕복 뒤에도 같은지, replay를 뺐을 때 세이브 용량 차이.
 * 3) replay를 조작한 세이브가 loadGame을 통과하는지, 통과하면 다시보기 동작(uiReducer 'replay')이 어떻게 되는지.
 * out.json을 주면 모든 replay와 현재 엔진의 승자를 기록한다(다른 엔진 버전과 비교용: phase13-replay-drift.ts).
 */
import { writeFileSync } from 'node:fs'
import { playAiTurn } from '../../../src/ai/index.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { BattleReplay, GameState } from '../../../src/core/types.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import { advanceMonth, newGame } from '../../../src/systems/index.ts'
import { loadGame } from '../../../src/systems/save.ts'
import { uiReducer } from '../../../src/ui/store.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'

const pack = parseContentPack(readContentDir('content'))
const out: { seed: number; index: number; won: boolean; winner: string; replay: BattleReplay }[] = []
let total = 0, mismatch = 0, mismatchAfterLoad = 0
let lastState: GameState | null = null
for (const seed of [1, 2, 3, 4, 5]) {
  const region = pack.regions[0]!
  const trainer = pack.trainers.filter(t => t.region === region.id)[0]!
  const created = newGame({ seed, playerRegion: region.id, playerTrainer: trainer.id, gender: 'male', length: 36, starterChoice: trainer.starters.choice[0] }, pack)
  let s: GameState = { ...created, factions: created.factions.map(f => ({ ...f, controller: 'ai' as const })) }
  for (let i = 0; i < 36 && s.status === 'playing'; i++) s = advanceMonth(playAiTurn(s, pack, {}), pack)
  // 세이브에는 플레이어 진영이 하나 있어야 한다: 끝난 뒤 첫 지역을 player로 되돌린다.
  s = { ...s, factions: s.factions.map(f => (f.id === region.id ? { ...f, controller: 'player' as const } : f)) }
  const loaded = loadGame(serialize(s), pack)
  s.log.forEach((e, index) => {
    if (e.type !== 'invasion' || !e.replay) return
    total++
    const r = simulateBattle(e.replay.setup, e.replay.rng, pack).log.result.winner
    if ((r === 'attacker') !== e.won) mismatch++
    const le = loaded.log[index]
    if (le?.type !== 'invasion' || !le.replay || (simulateBattle(le.replay.setup, le.replay.rng, pack).log.result.winner === 'attacker') !== e.won) mismatchAfterLoad++
    out.push({ seed, index, won: e.won, winner: r, replay: e.replay })
  })
  const full = serialize(s).length
  const stripped = serialize({ ...s, log: s.log.map(e => (e.type === 'invasion' && e.replay ? (({ replay: _r, ...rest }) => rest)(e) : e)) }).length
  const top6 = serialize({ ...s, log: s.log.map(e => (e.type === 'turn-ended' && e.top6 ? { turn: e.turn, type: 'turn-ended' as const } : e)) }).length
  console.log(`seed ${seed}: replays ${s.log.filter(e => e.type === 'invasion' && e.replay).length}, save ${(full / 1024).toFixed(1)} KB, replay ${((full - stripped) / 1024).toFixed(1)} KB (+${(((full - stripped) / stripped) * 100).toFixed(1)}%), top6 ${((full - top6) / 1024).toFixed(1)} KB`)
  lastState = s
}
console.log(`1-2) replays ${total}: winner ≠ recorded ${mismatch}, after save round trip ${mismatchAfterLoad}`)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out))

// 3) 조작된 replay
const s = lastState!
const idx = s.log.findIndex(e => e.type === 'invasion' && e.replay)
const base = s.log[idx] as Extract<GameState['log'][number], { type: 'invasion' }>
const tamper: [string, (r: BattleReplay) => void][] = [
  ['unknown species', r => { r.setup.attacker.units[0]!.species = 'missingno' }],
  ['cell outside the grid (x 50)', r => { r.setup.attacker.units[0]!.cell = { x: 50, y: 50 } }],
  ['two units on one cell', r => { r.setup.attacker.units[1] && (r.setup.attacker.units[1].cell = { ...r.setup.attacker.units[0]!.cell }) }],
  ['hp 0', r => { r.setup.attacker.units[0]!.hp = 0 }],
  ['no attacker units', r => { r.setup.attacker.units = [] }],
  ['30 units (grid max 10)', r => { r.setup.attacker.units = Array.from({ length: 30 }, (_, i) => ({ ...r.setup.attacker.units[0]!, pokemonId: `x${i}`, cell: { x: i % 3, y: Math.floor(i / 3) } })) }],
  ['damageDealt 100 (×100)', r => { r.setup.attacker.modifiers.damageDealt = 100 }],
  ['kind league on a war', r => { r.setup.kind = 'league' }],
]
for (const [label, mut] of tamper) {
  const replay = structuredClone(base.replay!)
  mut(replay)
  const log = s.log.map((e, i) => (i === idx ? { ...base, replay } : e))
  let loaded: GameState
  try { loaded = loadGame(serialize({ ...s, log }), pack) } catch (e) { console.log(`3) ${label}: load rejected (${String((e as Error).message).split('\n')[0]!.slice(0, 70)})`); continue }
  const ev = loaded.log[idx] as typeof base
  try {
    const ui = uiReducer(pack)({ screen: 'map', game: loaded } as never, { type: 'replay', replay: ev.replay! })
    const w = ui.screen === 'battle' ? ui.battle.logs[0]!.result.winner : '-'
    console.log(`3) ${label}: load OK → replay plays, winner ${w} (recorded won=${base.won})`)
  } catch (e) { console.log(`3) ${label}: load OK → replay THROWS ${(e as Error).name}: ${(e as Error).message.slice(0, 70)}`) }
}
