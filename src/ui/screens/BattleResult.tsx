import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'
import { maxHp } from '../../systems/roster/stats.ts'
import { battleFactors, damageRanks, type DamageRank } from '../battle-factors.ts'
import type { LastBattle } from '../store.ts'

interface Props {
  content: ContentPack
  game: GameState
  battle: LastBattle
  onBack: () => void
}

export function BattleResult({ content, game, battle, onBack }: Props) {
  const player = game.factions.find(f => f.controller === 'player')!
  const before = battle.before.factions.find(f => f.id === player.id)!
  const ids = [...new Set(battle.logs.flatMap(l => l.units.filter(u => u.side === 'attacker').map(u => u.pokemonId)))]
  const mine = ids.map(id => ({ pokemonId: id, fainted: battle.logs.some(l => l.units.some(u => u.pokemonId === id && u.fainted)) }))
  const last = battle.logs.at(-1)
  const won = last ? last.result.winner === 'attacker' : true
  const sailing = !last && battle.purpose.kind === 'invasion'
  const events = game.log.slice(battle.before.log.length).filter(e => e.type === 'gym-cleared' || e.type === 'league-challenge-failed' || e.type === 'elite-four-member-defeated' || e.type === 'became-champion' || e.type === 'node-captured' || e.type === 'squad-sailed')
  const node = (id: string) => content.nodeIndex[id]?.node.name ?? id
  return (
    <section aria-labelledby="result-title" className="panel">
      <h2 id="result-title">{sailing ? '출항' : won ? '승리' : '패배'} {last && <small>{last.result.reason === 'wipeout' ? '전멸' : '시간 종료'} · {Math.ceil(last.result.ticks / last.ticksPerSecond)}초{battle.logs.length > 1 ? ` · ${battle.logs.length}연전` : ''}</small>}</h2>
      {events.length > 0 && (
        <ul className="result-events">
          {events.map((e, i) => (
            <li key={i}>
              {e.type === 'gym-cleared' && `${e.leader}에게 승리! 배지 ${e.badges}개${e.auto ? ' (관장의 자녀: 도전 없이 클리어)' : ''}`}
              {e.type === 'league-challenge-failed' && `도전 실패 · 포켓달러 −${e.penalty}`}
              {e.type === 'elite-four-member-defeated' && `사천왕 ${e.name} 격파`}
              {e.type === 'became-champion' && `챔피언 ${e.defeated}에게 승리! 챔피언이 되었다`}
              {e.type === 'node-captured' && `${node(e.nodeId)} 점령!`}
              {e.type === 'squad-sailed' && `${node(e.to)}(으)로 출항했다. ${e.arriveTurn + 1}턴 말에 도착해 싸운다.`}
            </li>
          ))}
        </ul>
      )}
      {last && (
        <section className="battle-factors" aria-label="결정적 요인">
          <h3>결정적 요인</h3>
          <ol>{battleFactors(last, 'attacker', content).map((t, i) => <li key={i}>{t}</li>)}</ol>
          {(() => {
            const r = damageRanks(last, 'attacker', content)
            // playtest-5 B3: amounts and each one's share of the team total as a bar (real HP removed).
            const rows = (xs: DamageRank[], kind: 'dealt' | 'taken') => xs.map((x, i) => (
              <li key={i}>
                <span className="dmg-name">{x.name}</span>
                <span className={`dmg-bar ${kind}`} aria-hidden="true"><i style={{ width: `${Math.round(x.share * 100)}%` }} /></span>
                <small>{x.hp} HP ({Math.round(x.share * 100)}%)</small>
              </li>
            ))
            return (
              <div className="damage-ranks">
                <section aria-label="가한 피해량 순위"><h4>가한 피해량</h4><ol>{rows(r.dealt, 'dealt')}</ol></section>
                <section aria-label="받은 피해량 순위"><h4>받은 피해량</h4><ol>{rows(r.taken, 'taken')}</ol></section>
              </div>
            )
          })()}
        </section>
      )}
      <table className="buildings" data-testid="battle-result">
        <thead><tr><th scope="col">포켓몬</th><th scope="col">레벨</th><th scope="col">HP</th><th scope="col">경험치</th></tr></thead>
        <tbody>
          {mine.map(u => {
            const was = before.pokemon.find(p => p.id === u.pokemonId)!
            const now = player.pokemon.find(p => p.id === u.pokemonId)!
            const spWas = content.species[was.species]!
            const spNow = content.species[now.species]!
            return (
              <tr key={u.pokemonId}>
                <th scope="row">{spWas.name.ko}{spNow.id !== spWas.id ? ` → ${spNow.name.ko} (진화!)` : ''}</th>
                <td>{was.level}{now.level !== was.level ? ` → ${now.level}` : ''}</td>
                <td>{was.hp} → {now.hp} / {maxHp(spNow, now.level, content.balance)}{u.fainted ? ' (기절)' : ''}</td>
                <td>+{now.exp - was.exp}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <button type="button" className="primary" onClick={onBack}>지도로</button>
    </section>
  )
}
