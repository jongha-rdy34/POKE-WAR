import { lazy, Suspense, useMemo, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import { createRng } from '../../core/rng.ts'
import { randomSetup, speciesPool } from '../../systems/battle/sample.ts'
import { simulateBattle } from '../../systems/battle/simulate.ts'

const BattleView = lazy(() => import('../../battle-view/BattleView.tsx').then(m => ({ default: m.BattleView })))

/** Debug screen (?debug=battle): replays a random 10:10 war battle. */
export function DebugBattle({ content }: { content: ContentPack }) {
  const [seed, setSeed] = useState(1)
  const [finished, setFinished] = useState(false)
  const log = useMemo(() => {
    const pool = speciesPool(content, 'any')
    const r = randomSetup(createRng(seed), content, 'war', pool, pool)
    return simulateBattle(r.setup, r.rng, content).log
  }, [content, seed])
  return (
    <section aria-label="전투 디버그">
      <p>
        디버그 전투 · 시드 {seed} · 승자 {log.result.winner === 'attacker' ? '아군(왼쪽)' : '적(오른쪽)'} · {log.result.ticks}틱{' '}
        <button type="button" onClick={() => { setSeed(s => s + 1); setFinished(false) }}>다른 전투</button>
      </p>
      <Suspense fallback={<p>전투 화면을 불러오는 중…</p>}>
        <BattleView key={seed} log={log} content={content} onFinished={() => setFinished(true)} />
      </Suspense>
      {finished && <p role="status" data-testid="battle-finished">재생 끝 · 최종 HP가 로그와 같습니다.</p>}
    </section>
  )
}
