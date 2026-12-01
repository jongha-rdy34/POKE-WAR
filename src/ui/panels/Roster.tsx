import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction } from '../../core/types.ts'
import { rosterCap } from '../../systems/roster/pokemon.ts'
import { maxHp } from '../../systems/roster/stats.ts'

interface Props {
  content: ContentPack
  faction: Faction
  onCommand: (cmd: Command) => void
}

export function Roster({ content, faction, onCommand }: Props) {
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
