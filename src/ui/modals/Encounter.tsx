import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameEvent, GameState } from '../../core/types.ts'
import { captureChance } from '../../systems/roster/capture.ts'
import { commandBlocker } from '../../systems/index.ts'
import { Gender } from '../components/Gender.tsx'
import { Reason } from '../components/Reason.tsx'
import { speciesInfo } from '../labels.ts'

interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
}

/** This month's wild encounters. Unresolved ones expire when the month ends. */
export function Encounters({ content, game, faction, onCommand }: Props) {
  const open = game.encounters.filter(e => e.faction === faction.id)
  const isCapture = (l: GameEvent): l is Extract<GameEvent, { type: 'capture-succeeded' | 'capture-failed' }> =>
    (l.type === 'capture-succeeded' || l.type === 'capture-failed') && l.faction === faction.id
  const last = [...game.log].reverse().find(l => isCapture(l) && l.turn === game.turn) as Extract<GameEvent, { type: 'capture-succeeded' | 'capture-failed' }> | undefined
  return (
    <section className="panel encounters" aria-labelledby="enc-title" aria-live="polite">
      <h3 id="enc-title">이번 달 조우 <small>몬스터볼 {faction.resources.pokeballs ?? 0}</small></h3>
      {last && (
        <p className="enc-result">
          {last.type === 'capture-succeeded' ? '포획 성공' : '놓쳤다'}: {content.species[last.species]?.name.ko} Lv{last.level}
        </p>
      )}
      {open.length === 0 ? (
        <p>남은 조우가 없습니다. 다음 달에 새로 나타납니다.</p>
      ) : (
        <ul className="roster">
          {open.map(e => {
            const sp = content.species[e.species]!
            const attempt: Command = { type: 'attempt-capture', faction: faction.id, encounterId: e.id }
            const blocker = commandBlocker(game, attempt, content)
            const pct = e.guaranteed ? 100 : Math.round(captureChance(sp, faction, content) * 100)
            return (
              <li key={e.id}>
                <img src={sp.sprites.front} alt="" width={48} height={48} loading="lazy" />
                <span className="mon-name">{sp.name.ko}</span>
                <Gender gender={e.gender} />
                <span>Lv{e.level}</span>
                <small>{content.nodeIndex[e.nodeId]?.node.name}{e.guaranteed ? ' · 확정' : ''} · {pct}%</small>
                {(() => { const i = speciesInfo(sp, content); return <span className="mon-info">{i.types} · {i.moves} · {i.evolution}</span> })()}
                <button type="button" className="small" disabled={blocker !== null} aria-describedby={blocker ? `why-${e.id}` : undefined}
                  aria-label={`${sp.name.ko} 포획`} onClick={() => onCommand(attempt)}>
                  포획
                </button>
                <button type="button" className="small" aria-label={`${sp.name.ko} 넘기기`} onClick={() => onCommand({ type: 'skip-encounter', faction: faction.id, encounterId: e.id })}>
                  넘기기
                </button>
                <Reason id={`why-${e.id}`} reason={blocker} />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
