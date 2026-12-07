/**
 * Phase 13 리뷰 프로브 — 다시보기의 엔진 버전 의존성.
 * phase13-replay.ts가 만든 replays.json(HEAD 엔진의 승자 포함)을 다른 커밋의 엔진으로 다시 시뮬레이션해
 * 승자와 이벤트 수가 같은지 본다. 대상 커밋 체크아웃(예: git worktree)에서 실행한다.
 *   node docs/reviews/probes/phase13-replay-drift.ts replays.json
 */
import { readFileSync } from 'node:fs'
import { parseContentPack } from '../../../src/content/load.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'

const pack = parseContentPack(readContentDir('content'))
const list = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as { seed: number; index: number; won: boolean; winner: string; replay: { setup: never; rng: never } }[]
let diffWinner = 0, diffLog = 0
for (const r of list) {
  const log = simulateBattle(r.replay.setup, r.replay.rng, pack).log
  if (log.result.winner !== r.winner) { diffWinner++; console.log(`seed ${r.seed} #${r.index}: winner ${log.result.winner} here, ${r.winner} at HEAD (recorded won=${r.won})`) }
  if ((r as unknown as { events?: number }).events !== undefined && log.events.length !== (r as unknown as { events: number }).events) diffLog++
}
console.log(`replays ${list.length}: different winner ${diffWinner}`)
