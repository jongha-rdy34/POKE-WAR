import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameState } from '../../core/types.ts'
import { buildingLevel, nextLevelCost } from '../../systems/economy/buildings.ts'
import { commandBlocker } from '../../systems/index.ts'
import { Reason } from '../components/Reason.tsx'


interface Props {
  content: ContentPack
  game: GameState
  faction: Faction
  onCommand: (cmd: Command) => void
}

export function Buildings({ content, game, faction, onCommand }: Props) {
  const resourceName = (id: string) => content.resources.find(r => r.id === id)?.name ?? id
  const home = content.nodeIndex[faction.homeNodeId]?.node.name ?? faction.homeNodeId
  return (
    <section className="panel" aria-labelledby="buildings-title">
      <h3 id="buildings-title">건물 <small>본거지: {home} · 배지 {faction.badges}</small></h3>
      <table className="buildings">
        <thead>
          <tr><th scope="col">건물</th><th scope="col">레벨</th><th scope="col">다음 레벨 비용</th><th scope="col" /></tr>
        </thead>
        <tbody>
          {content.buildings.map(b => {
            const level = buildingLevel(faction, b.id)
            const max = content.balance.buildings[b.id]!.costs.length
            const cost = nextLevelCost(faction, b.id, content)
            const cmd: Command = { type: 'upgrade-building', faction: faction.id, building: b.id }
            const blocker = commandBlocker(game, cmd, content)
            return (
              <tr key={b.id}>
                <th scope="row" title={b.description}>{b.name}</th>
                <td>{level} / {max}</td>
                <td>{cost ? Object.entries(cost).map(([k, v]) => `${resourceName(k)} ${v}`).join(', ') : '—'}</td>
                <td>
                  <button type="button" disabled={blocker !== null} onClick={() => onCommand(cmd)} aria-describedby={blocker ? `why-${b.id}` : undefined}>
                    {level === 0 ? '건설' : '업그레이드'}
                  </button>
                  <Reason id={`why-${b.id}`} reason={blocker} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
