import { defenceRule } from '../modals/Tutorial.tsx'
import type { ContentPack } from '../../content/load.ts'
import type { GameState } from '../../core/types.ts'
import { defenseFactor, scoutDefenders } from '../../systems/conquest/invade.ts'

/** Scouting report of a node's defenders before an invasion (C4). Garrisons are deterministic, so this is exact. */
export function Scouting({ content, game, target }: { content: ContentPack; game: GameState; target: string }) {
  // The same public view the AI predicts from (CR1): species and level, never current HP.
  const scout = scoutDefenders(game, target, content)
  const members = scout.members
  const factor = defenseFactor(game, target, content)
  const rebels = game.rebellions.find(r => r.nodeId === target)
  const who = rebels ? (content.rebels.find(g => g.id === rebels.group)?.name ?? '야생 포켓몬') : scout.stationed ? '주둔 부대' : '수비대'
  return (
    <section className="panel scouting" aria-labelledby="scout-title">
      <h3 id="scout-title">정찰 보고 <small>{who} {members.length}마리</small></h3>
      <ul className="scout-list">
        {members.map((m, i) => (
          <li key={i}>
            <img src={content.species[m.species]!.sprites.front} alt="" width={40} height={40} loading="lazy" />
            {content.species[m.species]!.name.ko} Lv{m.level}
          </li>
        ))}
      </ul>
      {scout.stationed && <p><small>{defenceRule(content)}</small></p>}
      {factor < 1 && <p>방어 보정: 받는 피해 ×{factor.toFixed(2)} (방어 시설·항구)</p>}
    </section>
  )
}
