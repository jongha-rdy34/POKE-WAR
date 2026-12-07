/**
 * This month's wild encounters (plan-phase7 M6, U8; docs/design/08-playtest-2.md D): grouped by
 * region, then node blocks flowing side by side as the window allows; each card has the sprite
 * with its type marks under it, name, level and chance, and the capture / skip buttons. Only open
 * nodes have encounters (R1). Unresolved ones expire when the month ends.
 */
import { stoneAlternativePrice } from '../../systems/economy/buildings.ts'
import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameEvent, GameState } from '../../core/types.ts'
import { captureChance } from '../../systems/roster/capture.ts'
import { commandBlocker } from '../../systems/index.ts'
import { Gender } from '../components/Gender.tsx'
import { Reason } from '../components/Reason.tsx'
import { TypeMarks } from '../components/TypeMark.tsx'
import { speciesInfo } from '../labels.ts'
import { Sprite } from '../map/Sprite.tsx'

interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
}

export function Encounters({ content, game, faction, onCommand }: Props) {
  const open = game.encounters.filter(e => e.faction === faction.id)
  const isCapture = (l: GameEvent): l is Extract<GameEvent, { type: 'capture-succeeded' | 'capture-failed' }> =>
    (l.type === 'capture-succeeded' || l.type === 'capture-failed') && l.faction === faction.id
  const last = [...game.log].reverse().find(l => isCapture(l) && l.turn === game.turn) as Extract<GameEvent, { type: 'capture-succeeded' | 'capture-failed' }> | undefined
  const nodes = [...new Set(open.map(e => e.nodeId))]
  const regions = content.regions.filter(r => nodes.some(n => content.nodeIndex[n]?.regionId === r.id))
  return (
    <section className="encounters" aria-labelledby="enc-title" aria-live="polite">
      <h3 id="enc-title">이번 달 조우 <small>◓ 몬스터볼 {faction.resources.pokeballs ?? 0} · 열린 거점에서만 나타남</small></h3>
      {last && (
        <p className="enc-result">
          {last.type === 'capture-succeeded' ? '포획 성공' : '놓쳤다'}: {content.species[last.species]?.name.ko} Lv{last.level}
        </p>
      )}
      {open.length === 0 ? <p>남은 조우가 없습니다. 다음 달에 새로 나타납니다.</p> : regions.map(r => (
        <section key={r.id} className="enc-region" aria-label={`${r.name} 조우`}>
          <h4 className="enc-region-title">{r.name}</h4>
          <div className="enc-flow">
            {nodes.filter(n => content.nodeIndex[n]?.regionId === r.id).map(node => (
              <div key={node} className="enc-node">
                <h4>{content.nodeIndex[node]?.node.name}</h4>
                <ul className="card-grid compact">
                  {open.filter(e => e.nodeId === node).map(e => {
                    const sp = content.species[e.species]!
                    const attempt: Command = { type: 'attempt-capture', faction: faction.id, encounterId: e.id }
                    const blocker = commandBlocker(game, attempt, content)
                    const pct = e.guaranteed ? 100 : Math.round(captureChance(sp, faction, content) * 100)
                    const info = speciesInfo(sp, content, faction.league.champion, faction.buildings['research-lab'] ?? 0, stoneAlternativePrice(faction, content))
                    return (
                      <li key={e.id} className={`card enc-card${e.guaranteed ? ' guaranteed' : ''}`}>
                        <div className="enc-art">
                          <Sprite species={e.species} content={content} size={52} />
                          <TypeMarks types={sp.types} size={20} row />
                        </div>
                        <div className="enc-body">
                          <p><span className="mon-name">{sp.name.ko}</span><Gender gender={e.gender} /> <b>Lv{e.level}</b> <small>{pct}%{e.guaranteed ? ' 확정' : ''}</small></p>
                          <p className="mon-info">{info.moves}</p>
                          <p className="enc-actions">
                            <button type="button" className="small primary" disabled={blocker !== null} aria-describedby={blocker ? `why-${e.id}` : undefined}
                              aria-label={`${sp.name.ko} 포획`} onClick={() => onCommand(attempt)}>포획</button>
                            <button type="button" className="small" aria-label={`${sp.name.ko} 넘기기`} onClick={() => onCommand({ type: 'skip-encounter', faction: faction.id, encounterId: e.id })}>넘기기</button>
                            <Reason id={`why-${e.id}`} reason={blocker} />
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </section>
  )
}
