import { useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameState } from '../../core/types.ts'
import { seaNeighbours, seaTravelTurns, squadCap } from '../../systems/conquest/squads.ts'
import { commandBlocker } from '../../systems/index.ts'
import { adjacentNodes } from '../../systems/league/army.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { Gender } from '../components/Gender.tsx'
import { Reason } from '../components/Reason.tsx'
import type { BattlePurpose } from '../store.ts'

interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
  onInvade: (purpose: BattlePurpose) => void
}

/** Squads (C1/C4): form, edit, move, invade. Invasion opens the pre-battle screen with a scouting report. */
export function Squads({ content, game, faction, onCommand, onInvade }: Props) {
  const max = content.balance.conquest.maxSquadSize
  const cap = squadCap(faction, content)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [disbanding, setDisbanding] = useState<string | null>(null)
  const nodeName = (id: string) => content.nodeIndex[id]?.node.name ?? id
  const ownerOf = (id: string) => game.nodes.find(n => n.id === id)?.owner ?? null
  const species = (id: string) => faction.pokemon.find(p => p.id === id)
  const inOther = (id: string, self: string | null) => faction.squads.some(s => s.id !== self && s.pokemonIds.includes(id))

  const startEdit = (id: string | 'new') => {
    setEditing(id)
    setPicked(id === 'new' ? [] : faction.squads.find(s => s.id === id)!.pokemonIds)
  }
  const save = () => {
    const cmd: Command = editing === 'new'
      ? { type: 'form-squad', faction: faction.id, pokemonIds: picked }
      : { type: 'set-squad', faction: faction.id, squadId: editing!, pokemonIds: picked }
    onCommand(cmd)
    setEditing(null)
  }
  const formCmd: Command = { type: 'form-squad', faction: faction.id, pokemonIds: picked.length ? picked : ['?'] }
  const formBlocked = faction.squads.length >= cap ? `squad limit ${cap} reached` : null

  return (
    <section className="panel" aria-labelledby="squads-title">
      <h3 id="squads-title">부대 <small>{faction.squads.length} / {cap} · 부대마다 최대 {max}마리 · 다른 지역 침공은 사천왕 통과 후</small></h3>
      {faction.squads.length === 0 && <p>편성한 부대가 없습니다. 부대는 본거지에서 편성되고 한 달에 한 칸 움직입니다.</p>}
      <ul className="squads">
        {faction.squads.map((sq, i) => {
          const label = `${i + 1}부대`
          const moves = [...adjacentNodes(sq.nodeId, content), ...seaNeighbours(sq.nodeId, content)]
          const own = moves.filter(n => ownerOf(n) === faction.id)
          const enemy = moves.filter(n => ownerOf(n) !== faction.id)
          return (
            <li key={sq.id} className="squad">
              <strong>{label}</strong>{' '}
              <span>{sq.voyage ? `항해 중: ${nodeName(sq.nodeId)} → ${nodeName(sq.voyage.to)} (${sq.voyage.arriveTurn + 1}턴 말 도착)` : `위치: ${nodeName(sq.nodeId)}`}</span>
              {sq.movedTurn === game.turn && !sq.voyage && <span className="tag">이번 달 행동함</span>}
              <div className="squad-members">
                {sq.pokemonIds.map(id => {
                  const p = species(id)
                  if (!p) return null
                  return (
                    <span key={id} className={canBattle(p, game.turn) ? '' : 'fainted'}>
                      {content.species[p.species]!.name.ko}<Gender gender={p.gender} /> Lv{p.level}
                    </span>
                  )
                })}
              </div>
              {!sq.voyage && (
                <div className="squad-actions">
                  {own.map(n => {
                    const cmd: Command = { type: 'move-squad', faction: faction.id, squadId: sq.id, to: n }
                    const blocker = commandBlocker(game, cmd, content)
                    const sea = seaNeighbours(sq.nodeId, content).includes(n)
                    return (
                      <button key={`m-${n}`} type="button" className="small" disabled={blocker !== null}
                        aria-label={`${label}을 ${nodeName(n)}(으)로 ${sea ? `출항 (${seaTravelTurns(faction.id, content)}개월)` : '이동'}`} onClick={() => onCommand(cmd)}>
                        {sea ? '⛵ ' : '→ '}{nodeName(n)}
                      </button>
                    )
                  })}
                  {enemy.map(n => {
                    const ready = sq.pokemonIds.filter(id => { const p = species(id); return p && canBattle(p, game.turn) })
                    const probe: Command = {
                      type: 'invade', faction: faction.id, squadId: sq.id, target: n, tactic: 'aggressive',
                      units: ready.slice(0, 1).map(id => ({ pokemonId: id, role: 'assault' as const, cell: { x: 0, y: 0 } })),
                    }
                    const blocker = ready.length ? commandBlocker(game, probe, content) : 'choose at least one pokemon'
                    const why = `why-inv-${sq.id}-${n}`
                    return (
                      <span key={`i-${n}`}>
                        <button type="button" className="small danger" disabled={blocker !== null} aria-describedby={blocker ? why : undefined}
                          aria-label={`${label}으로 ${nodeName(n)} 침공`} onClick={() => onInvade({ kind: 'invasion', squadId: sq.id, target: n })}>
                          ⚔ {nodeName(n)}
                        </button>
                        <Reason id={why} reason={blocker} />
                      </span>
                    )
                  })}
                  <button type="button" className="small" onClick={() => startEdit(sq.id)}>편성 변경</button>
                  {disbanding === sq.id ? (
                    <span role="group" aria-label={`${label} 해산 확인`}>
                      <button type="button" className="small danger" onClick={() => { setDisbanding(null); onCommand({ type: 'disband-squad', faction: faction.id, squadId: sq.id }) }}>해산 확인</button>
                      <button type="button" className="small" onClick={() => setDisbanding(null)}>취소</button>
                    </span>
                  ) : (
                    <button type="button" className="small" onClick={() => setDisbanding(sq.id)}>해산</button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {editing === null ? (
        <p>
          <button type="button" disabled={formBlocked !== null} aria-describedby={formBlocked ? 'why-form' : undefined} onClick={() => startEdit('new')}>새 부대 편성</button>
          <Reason id="why-form" reason={formBlocked} />
        </p>
      ) : (
        <fieldset className="choice">
          <legend>{editing === 'new' ? '새 부대' : '편성 변경'} ({picked.length}/{max})</legend>
          <ul className="roster">
            {faction.pokemon.filter(p => !inOther(p.id, editing === 'new' ? null : editing)).sort((a, b) => b.level - a.level).map(p => (
              <li key={p.id}>
                <label>
                  <input type="checkbox" checked={picked.includes(p.id)} disabled={!picked.includes(p.id) && picked.length >= max}
                    onChange={() => setPicked(xs => (xs.includes(p.id) ? xs.filter(x => x !== p.id) : [...xs, p.id]))} />
                  {content.species[p.species]!.name.ko} Lv{p.level}
                </label>
              </li>
            ))}
          </ul>
          <button type="button" className="primary" disabled={picked.length === 0 || (editing === 'new' && commandBlocker(game, formCmd, content) !== null)} onClick={save}>저장</button>{' '}
          <button type="button" onClick={() => setEditing(null)}>취소</button>
        </fieldset>
      )}
    </section>
  )
}
