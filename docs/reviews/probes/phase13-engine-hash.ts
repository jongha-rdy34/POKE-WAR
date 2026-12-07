/**
 * Phase 13 리뷰 프로브 — 같은 전투 설정·RNG를 엔진 버전마다 돌려 로그 해시를 비교한다.
 * 설정: Codex #9-1 회귀 테스트와 같은 "HP 10% 뮤츠(체력 보존) vs 잠만보 2" 전쟁.
 *   node docs/reviews/probes/phase13-engine-hash.ts   (비교할 커밋마다 실행)
 */
import { createHash } from 'node:crypto'
import { parseContentPack } from '../../../src/content/load.ts'
import { createRng } from '../../../src/core/rng.ts'
import { simulateBattle } from '../../../src/systems/battle/simulate.ts'
import { computeStats } from '../../../src/systems/roster/stats.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'

const pack = parseContentPack(readContentDir('content'))
const unit = (id: string, species: string, x: number, y: number, level: number, share = 1) =>
  ({ pokemonId: id, species, level, hp: Math.max(1, Math.round(computeStats(pack.species[species]!, level, pack.balance).hp * share)), role: 'hold' as const, cell: { x, y } })
const side = (units: ReturnType<typeof unit>[], tactic: 'aggressive' | 'preserve') => ({ faction: null, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units })
for (const tactic of ['aggressive', 'preserve'] as const) {
  const log = simulateBattle({ kind: 'war', attacker: side([unit('m', 'mewtwo', 2, 3, 70, 0.1)], tactic), defender: side([unit('a', 'snorlax', 9, 2, 60), unit('b', 'snorlax', 9, 5, 60)], 'aggressive') }, createRng(1), pack).log
  console.log(tactic, 'winner', log.result.winner, 'events', log.events.length, 'hash', createHash('sha256').update(JSON.stringify(log)).digest('hex').slice(0, 12))
}
