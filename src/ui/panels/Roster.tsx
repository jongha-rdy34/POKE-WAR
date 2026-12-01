import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameState } from '../../core/types.ts'
import { commandBlocker } from '../../systems/index.ts'
import { rosterCap } from '../../systems/roster/pokemon.ts'
import { maxHp } from '../../systems/roster/stats.ts'
import { speciesInfo } from '../labels.ts'

interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
}

const TRIGGER_KO = { stone: '돌', trade: '교류', other: '특수', level: '레벨' } as const

export function Roster({ content, game, faction, onCommand }: Props) {
  return (
    <section className="panel" aria-labelledby="roster-title">
      <h3 id="roster-title">보유 포켓몬 <small>{faction.pokemon.length} / {rosterCap(faction, content.balance)}</small></h3>
      <ul className="roster">
        {faction.pokemon.map(p => {
          const sp = content.species[p.species]!
          return (
            <li key={p.id}>
              <img src={sp.sprites.front} alt="" width={48} height={48} loading="lazy" />
              <span className="mon-name">{sp.name.ko}</span>
              <span>Lv{p.level}</span>
              <span>HP {p.hp}/{maxHp(sp, p.level, content.balance)}</span>
              {(() => { const i = speciesInfo(sp, content); return <span className="mon-info">{i.types} · {i.moves} · {i.evolution}</span> })()}
              {(faction.resources[content.balance.roster.rareCandyResource] ?? 0) > 0 && (
                <button type="button" className="small" disabled={commandBlocker(game, { type: 'use-rare-candy', faction: faction.id, pokemonId: p.id }, content) !== null}
                  onClick={() => onCommand({ type: 'use-rare-candy', faction: faction.id, pokemonId: p.id })}>
                  이상한사탕
                </button>
              )}
              {sp.evolution.to.filter(l => l.trigger === 'stone' || l.trigger === 'trade').map(l => {
                const cmd: Command = { type: 'evolve', faction: faction.id, pokemonId: p.id, into: l.species }
                const blocker = commandBlocker(game, cmd, content)
                return (
                  <button key={l.species} type="button" className="small" disabled={blocker !== null} title={blocker ?? undefined} onClick={() => onCommand(cmd)}>
                    {TRIGGER_KO[l.trigger]} 진화: {content.species[l.species]?.name.ko}
                  </button>
                )
              })}
              <button
                type="button"
                className="small"
                aria-label={`${sp.name.ko} 방출`}
                onClick={() => onCommand({ type: 'release-pokemon', faction: faction.id, pokemonId: p.id })}
              >
                방출
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
