import { useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameState } from '../../core/types.ts'
import { commandBlocker } from '../../systems/index.ts'
import { rosterCap, rosterCount } from '../../systems/roster/pokemon.ts'
import { maxHp } from '../../systems/roster/stats.ts'
import { Gender } from '../components/Gender.tsx'
import { Reason } from '../components/Reason.tsx'
import { speciesInfo } from '../labels.ts'

interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
}

const TRIGGER_KO = { stone: '돌', trade: '교류', other: '특수', level: '레벨' } as const

export function Roster({ content, game, faction, onCommand }: Props) {
  /** Pokemon whose release waits for confirmation (review I5: release cannot be undone). */
  const [releasing, setReleasing] = useState<string | null>(null)
  return (
    <section className="panel" aria-labelledby="roster-title">
      <h3 id="roster-title">보유 포켓몬 <small>{rosterCount(faction, content)} / {rosterCap(faction, content.balance)}{faction.pokemon.length > rosterCount(faction, content) ? ` (+전설 ${faction.pokemon.length - rosterCount(faction, content)})` : ''}</small></h3>
      <ul className="roster">
        {faction.pokemon.map(p => {
          const sp = content.species[p.species]!
          return (
            <li key={p.id}>
              <img src={sp.sprites.front} alt="" width={48} height={48} loading="lazy" />
              <span className="mon-name">{sp.name.ko}</span>
              <Gender gender={p.gender} />
              <span>Lv{p.level}</span>
              <span>HP {p.hp}/{maxHp(sp, p.level, content.balance)}</span>
              {(() => { const i = speciesInfo(sp, content, faction.league.champion); return <span className="mon-info">{i.types} · {i.moves} · {i.evolution}</span> })()}
              {(faction.resources[content.balance.roster.rareCandyResource] ?? 0) > 0 && (() => {
                const cmd: Command = { type: 'use-rare-candy', faction: faction.id, pokemonId: p.id }
                const blocker = commandBlocker(game, cmd, content)
                return (
                  <>
                    <button type="button" className="small" disabled={blocker !== null} aria-label={`${sp.name.ko} 이상한사탕 사용`}
                      aria-describedby={blocker ? `why-candy-${p.id}` : undefined} onClick={() => onCommand(cmd)}>
                      이상한사탕
                    </button>
                    <Reason id={`why-candy-${p.id}`} reason={blocker} />
                  </>
                )
              })()}
              {sp.evolution.to.filter(l => l.trigger === 'stone' || l.trigger === 'trade').map(l => {
                const cmd: Command = { type: 'evolve', faction: faction.id, pokemonId: p.id, into: l.species }
                const blocker = commandBlocker(game, cmd, content)
                const why = `why-evo-${p.id}-${l.species}`
                return (
                  <span key={l.species}>
                    <button type="button" className="small" disabled={blocker !== null} aria-describedby={blocker ? why : undefined} onClick={() => onCommand(cmd)}>
                      {TRIGGER_KO[l.trigger]} 진화: {content.species[l.species]?.name.ko}
                    </button>
                    <Reason id={why} reason={blocker} />
                  </span>
                )
              })}
              <span className="release">
                {releasing === p.id ? (
                  <span role="group" aria-label={`${sp.name.ko} 방출 확인`}>
                    <small>정말 방출할까요? 되돌릴 수 없습니다.</small>{' '}
                    <button type="button" className="small danger" onClick={() => { setReleasing(null); onCommand({ type: 'release-pokemon', faction: faction.id, pokemonId: p.id }) }}>
                      방출 확인
                    </button>{' '}
                    {/* Focus lands on the safe choice. */}
                    <button type="button" className="small" autoFocus onClick={() => setReleasing(null)}>취소</button>
                  </span>
                ) : (
                  <button type="button" className="small" aria-label={`${sp.name.ko} 방출`} onClick={() => setReleasing(p.id)}>방출</button>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
