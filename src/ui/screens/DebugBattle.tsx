import { lazy, Suspense, useMemo, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import { createRng } from '../../core/rng.ts'
import { randomSetup, speciesPool } from '../../systems/battle/sample.ts'
import { simulateBattle } from '../../systems/battle/simulate.ts'

const BattleView = lazy(() => import('../../battle-view/BattleView.tsx').then(m => ({ default: m.BattleView })))

/**
 * Debug screen (?debug=battle): replays a random 10:10 war battle. With `&cutin=1` (phase 12 L2)
 * the first attacker is treated as a super legend whose moves all show a cut-in. With
 * `&legend=<species>` (phase 12 L6) the first attacker is that legend, with its signature moves.
 */
export function DebugBattle({ content }: { content: ContentPack }) {
  const [seed, setSeed] = useState(1)
  const [finished, setFinished] = useState(false)
  const legend = new URLSearchParams(window.location.search).get('legend')
  const log = useMemo(() => {
    const pool = speciesPool(content, 'any')
    const r = randomSetup(createRng(seed), content, 'war', pool, pool)
    const lead = r.setup.attacker.units[0]!
    const setup = legend && content.species[legend]
      ? { ...r.setup, attacker: { ...r.setup.attacker, units: [{ ...lead, species: legend, hp: Math.max(lead.hp, 1) * 2 }, ...r.setup.attacker.units.slice(1)] } }
      : r.setup
    return simulateBattle(setup, r.rng, content).log
  }, [content, seed, legend])
  const cutin = new URLSearchParams(window.location.search).get('cutin') === '1'
  const presentation = useMemo(() => {
    const hero = log.units[0]!
    return cutin ? { tiers: { [hero.species]: 'box' as const }, moves: Object.fromEntries(hero.moves.map(m => [m, { cutIn: true }])) } : undefined
  }, [log, cutin])
  return (
    <section aria-label="전투 디버그">
      <p>
        디버그 전투 · 시드 {seed} · 승자 {log.result.winner === 'attacker' ? '아군(왼쪽)' : '적(오른쪽)'} · {log.result.ticks}틱{' '}
        <button type="button" onClick={() => { setSeed(s => s + 1); setFinished(false) }}>다른 전투</button>
      </p>
      <Suspense fallback={<p>전투 화면을 불러오는 중…</p>}>
        <BattleView key={seed} log={log} content={content} onFinished={() => setFinished(true)} {...(presentation ? { presentation } : {})} />
      </Suspense>
      {finished && <p role="status" data-testid="battle-finished">재생 끝 · 최종 HP가 로그와 같습니다.</p>}
    </section>
  )
}
