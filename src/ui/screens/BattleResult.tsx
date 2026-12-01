import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'
import { maxHp } from '../../systems/roster/stats.ts'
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
  const mine = battle.log.units.filter(u => u.side === 'attacker')
  const won = battle.log.result.winner === 'attacker'
  return (
    <section aria-labelledby="result-title" className="panel">
      <h2 id="result-title">{won ? '승리' : '패배'} <small>{battle.log.result.reason === 'wipeout' ? '전멸' : '시간 종료'} · {Math.ceil(battle.log.result.ticks / battle.log.ticksPerSecond)}초</small></h2>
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
