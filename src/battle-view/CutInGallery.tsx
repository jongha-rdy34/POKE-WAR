/**
 * ?debug=cutin (phase 12 L1): every super legend's cut-in at 1×, 2× and 4×, attacker or defender
 * side, with pause / resume and the reduced version. The measured length of the last run is shown
 * so the timings (1.0 s, 0.5 s, toast) can be checked by eye and by e2e.
 */
import { useRef, useState } from 'react'
import type { ContentPack } from '../content/load.ts'
import type { PokemonType } from '../content/schema.ts'
import { artImage } from '../ui/assets.ts'
import { CutIn, type CutInSpeed } from './CutIn.tsx'

/** Sample signature move per super legend (names from the user's draft, design 10 appendix). */
export const CUT_IN_SAMPLES: { species: string; move: string; type: PokemonType }[] = [
  { species: 'mewtwo', move: '사이코브레이크', type: 'psychic' },
  { species: 'lugia', move: '에어로블라스트', type: 'flying' },
  { species: 'ho-oh', move: '성스러운불꽃', type: 'fire' },
  { species: 'groudon', move: '단애의칼', type: 'ground' },
  { species: 'kyogre', move: '근원의파동', type: 'water' },
  { species: 'rayquaza', move: '화룡점정', type: 'flying' },
  { species: 'dialga', move: '시간의포효', type: 'dragon' },
  { species: 'palkia', move: '공간절단', type: 'dragon' },
  { species: 'giratina', move: '섀도다이브', type: 'ghost' },
]

/** Wall clock for measuring runs (event handlers only). */
const now = () => performance.now()

export function CutInGallery({ content }: { content: ContentPack }) {
  const [run, setRun] = useState<{ key: number; species: string; speed: CutInSpeed } | null>(null)
  const [side, setSide] = useState<'attacker' | 'defender'>('attacker')
  const [paused, setPaused] = useState(false)
  const [reduced, setReduced] = useState(false)
  const [last, setLast] = useState<string | null>(null)
  const started = useRef(0)
  const pausedFor = useRef(0)
  const pausedAt = useRef<number | null>(null)
  const play = (species: string, speed: CutInSpeed) => {
    started.current = now()
    pausedFor.current = 0
    pausedAt.current = null
    setPaused(false)
    setLast(null)
    setRun(r => ({ key: (r?.key ?? 0) + 1, species, speed }))
  }
  const togglePause = () => {
    if (paused) { pausedFor.current += now() - (pausedAt.current ?? now()); pausedAt.current = null } else pausedAt.current = now()
    setPaused(p => !p)
  }
  const sample = CUT_IN_SAMPLES.find(s => s.species === run?.species)
  return (
    <section className="cutin-gallery" aria-label="컷인 갤러리">
      <h2>초전설 컷인</h2>
      <p className="cutin-controls">
        <label><input type="checkbox" checked={side === 'defender'} onChange={e => setSide(e.target.checked ? 'defender' : 'attacker')} /> 적군 쪽(오른쪽)</label>{' '}
        <label><input type="checkbox" checked={reduced} onChange={e => setReduced(e.target.checked)} /> 강한 연출 줄이기</label>{' '}
        <button type="button" disabled={!run} onClick={togglePause}>{paused ? '재개' : '일시정지'}</button>{' '}
        <output aria-label="마지막 재생 시간">{last ?? '-'}</output>
      </p>
      <div className="cutin-stage">
        {run && sample && (
          <CutIn
            key={run.key}
            name={content.species[sample.species]?.name.ko ?? sample.species}
            moveName={sample.move}
            type={sample.type}
            side={side}
            speed={run.speed}
            paused={paused}
            reduced={reduced}
            image={artImage(sample.species)}
            sprite={content.species[sample.species]?.sprites.front ?? ''}
            onDone={() => { setLast(`${((now() - started.current - pausedFor.current) / 1000).toFixed(2)}초`); setRun(null) }}
          />
        )}
      </div>
      <table className="cutin-table">
        <tbody>
          {CUT_IN_SAMPLES.map(s => (
            <tr key={s.species}>
              <th scope="row">{content.species[s.species]?.name.ko} · {s.move}</th>
              {([1, 2, 4] as const).map(sp => (
                <td key={sp}><button type="button" className="small" onClick={() => play(s.species, sp)}>{sp}배속</button></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
