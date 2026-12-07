/**
 * playtest-7 C6: how the game was won or lost — timeline, top-6 level graph and score breakdown,
 * all from the save log. Battles that kept a replay can be watched again.
 */
import { useEffect, useMemo, useRef } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { BattleReplay, GameState } from '../../core/types.ts'
import { scoreBreakdown } from '../../systems/conquest/victory.ts'
import { FACTION_COLOR } from '../map/colors.ts'
import { buildStory } from '../story.ts'

interface Props {
  content: ContentPack
  game: GameState
  onReplay: (replay: BattleReplay, nodeId?: string) => void
  onClose: () => void
}

const W = 560
const H = 200
const PAD = { left: 32, right: 12, top: 12, bottom: 24 }

export function Story({ content, game, onReplay, onClose }: Props) {
  const me = game.factions.find(f => f.controller === 'player')!
  // Opening (or coming back from a replay) brings the story into view.
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [])
  const story = useMemo(() => buildStory(game.log, me.id, content), [game.log, me.id, content])
  const region = (id: string) => content.regions.find(r => r.id === id)?.name ?? id
  const perYear = content.balance.game.monthsPerYear
  const when = (turn: number) => `${Math.floor(turn / perYear) + 1}년 ${(turn % perYear) + 1}월`
  return (
    <section className="panel story" aria-labelledby="story-title">
      {/* Codex #10 N7: the close button sits beside the title, not inside it (the title reads "경위"). */}
      <div className="story-head">
        <h2 id="story-title" ref={title} tabIndex={-1}>경위</h2>
        <button type="button" className="small" onClick={onClose}>경위 닫기</button>
      </div>
      {!story.timeline.some(t => t.replay) && <p><small>다시볼 수 있는 전투가 없습니다. 수도 전투와 내 침공·방어만 기록하며, 이전 버전 세이브에는 기록이 없습니다.</small></p>}

      <h3>주요 사건</h3>
      {story.timeline.length === 0 ? <p><small>기록된 주요 사건이 없습니다.</small></p> : (
        <ol className="story-timeline">
          {story.timeline.map(t => (
            <li key={t.index} className={`tone-${t.tone}`}>
              <span className="story-when">{when(t.turn)}</span> {t.text}
              {t.replay && <> <button type="button" className="small" onClick={() => onReplay(t.replay!, t.nodeId)}>전투 다시보기</button></>}
            </li>
          ))}
        </ol>
      )}

      <h3>상위 6마리 평균 레벨</h3>
      <LevelGraph content={content} levels={story.levels} when={when} />

      <h3>점수 내역</h3>
      <table className="buildings story-score">
        <thead><tr><th scope="col">진영</th><th scope="col">거점</th><th scope="col">도감</th><th scope="col">배지</th><th scope="col">평균 안정도</th><th scope="col">합계</th></tr></thead>
        <tbody>
          {game.factions.map(f => ({ f, b: scoreBreakdown(game, f.id, content) })).sort((a, b) => b.b.total - a.b.total).map(({ f, b }) => (
            <tr key={f.id}>
              <th scope="row">{region(f.id)}{f.id === me.id ? ' (나)' : ''}</th>
              <td>{b.nodes}곳 = {b.points.nodes}</td><td>{b.species}종 = {b.points.species}</td><td>{b.badges}개 = {b.points.badges}</td><td>{b.points.stability}</td><td><strong>{b.total}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function LevelGraph({ content, levels, when }: { content: ContentPack; levels: { turn: number; top6: Record<string, number> }[]; when: (t: number) => string }) {
  if (levels.length < 2) return <p><small>이 세이브에는 달마다의 레벨 기록이 없습니다(이전 버전 세이브).</small></p>
  const factions = Object.keys(levels[0]!.top6)
  const max = Math.max(10, ...levels.flatMap(l => Object.values(l.top6)))
  const first = levels[0]!.turn
  const last = levels.at(-1)!.turn
  const x = (turn: number) => PAD.left + ((turn - first) / Math.max(1, last - first)) * (W - PAD.left - PAD.right)
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom)
  const ticks = [0, Math.round(max / 2), Math.round(max)]
  const final = levels.at(-1)!.top6
  return (
    <figure className="story-graph">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`진영별 상위 6마리 평균 레벨, ${when(first)}부터 ${when(last)}까지. 마지막: ${factions.map(f => `${content.regions.find(r => r.id === f)?.name ?? f} ${final[f]}`).join(', ')}`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
            <text x={PAD.left - 4} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6}>{when(first)}</text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end">{when(last)}</text>
        {factions.map(f => (
          <polyline key={f} fill="none" stroke={FACTION_COLOR[f] ?? 'currentColor'} strokeWidth={2}
            points={levels.map(l => `${x(l.turn).toFixed(1)},${y(l.top6[f] ?? 0).toFixed(1)}`).join(' ')} />
        ))}
      </svg>
      <figcaption className="story-legend">
        {factions.map(f => <span key={f}><i style={{ background: FACTION_COLOR[f] ?? 'currentColor' }} aria-hidden="true" /> {content.regions.find(r => r.id === f)?.name ?? f} {final[f]}</span>)}
      </figcaption>
      {/* Codex #10 N7: the numbers behind the lines (when one overtook another), month by month. */}
      <details className="story-table">
        <summary>달마다 수치 표로 보기</summary>
        <table className="buildings">
          <thead><tr><th scope="col">달</th>{factions.map(f => <th key={f} scope="col">{content.regions.find(r => r.id === f)?.name ?? f}</th>)}</tr></thead>
          <tbody>
            {levels.map(l => <tr key={l.turn}><th scope="row">{when(l.turn)}</th>{factions.map(f => <td key={f}>{l.top6[f] ?? '-'}</td>)}</tr>)}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
