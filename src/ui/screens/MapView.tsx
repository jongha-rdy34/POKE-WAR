import type { ContentPack } from '../../content/load.ts'
import { calendar } from '../../core/turn.ts'
import type { Command, GameState } from '../../core/types.ts'
import { commandBlocker } from '../../systems/index.ts'
import { Buildings } from '../panels/Buildings.tsx'
import { Encounters } from '../modals/Encounter.tsx'
import { Roster } from '../panels/Roster.tsx'

interface Props {
  content: ContentPack
  game: GameState
  onNextMonth: () => void
  onQuit: () => void
  onCommand: (cmd: Command) => void
  onMockBattle: () => void
}

export function MapView({ content, game, onNextMonth, onQuit, onCommand, onMockBattle }: Props) {
  const { year, month } = calendar(game, content.balance)
  const player = game.factions.find(f => f.controller === 'player')
  const trainerName = (id: string) => content.trainers.find(t => t.id === id)?.name ?? id
  const regionName = (id: string | null) => (id ? content.regions.find(r => r.id === id)?.name ?? id : '없음')
  const ownerOf = (nodeId: string) => game.nodes.find(n => n.id === nodeId)?.owner ?? null
  const nodeName = (nodeId: string) => content.nodeIndex[nodeId]?.node.name ?? nodeId
  const links = (nodeId: string) =>
    [...content.regions.flatMap(r => r.edges), ...content.connections]
      .filter(e => e.from === nodeId || e.to === nodeId)
      .map(e => ({ to: e.from === nodeId ? e.to : e.from, sea: e.kind === 'sea' }))

  return (
    <section aria-label="지도">
      <header className="turn-bar">
        <strong>{year}년 차 {month}월</strong>
        <span>턴 {game.turn}{game.length === 'unlimited' ? '' : ` / ${game.length}`}</span>
        {game.status === 'ended' && <span className="ended">게임 종료</span>}
        <button type="button" className="primary" onClick={onNextMonth} disabled={game.status === 'ended'}>다음 달</button>
        <button type="button" onClick={onMockBattle} disabled={game.status === 'ended'}>모의 전투</button>
        <button type="button" onClick={onQuit}>새 게임</button>
      </header>

      {player && (
        <p className="resources" aria-label="내 자원">
          {regionName(player.id)} · {trainerName(player.trainerId)} ·{' '}
          {content.resources.map(r => `${r.name} ${player.resources[r.id] ?? 0}`).join(' · ')}
        </p>
      )}

      {player && <Encounters content={content} game={game} faction={player} onCommand={onCommand} />}
      {player && <Roster content={content} game={game} faction={player} onCommand={onCommand} />}
      {player && <Buildings content={content} game={game} faction={player} onCommand={onCommand} />}

      <div className="regions">
        {content.regions.map(region => (
          <article key={region.id} className="region">
            <h3>
              {region.name} <small>{trainerName(game.factions.find(f => f.id === region.id)?.trainerId ?? '')}</small>
            </h3>
            <ul>
              {region.nodes.map(node => (
                <li key={node.id}>
                  <span className="node-name">{node.name}</span>
                  {node.capital && <span className="tag capital">수도</span>}
                  {node.port && <span className="tag port">항구</span>}
                  <span className="owner">소유: {regionName(ownerOf(node.id))}</span>
                  <span className="owner">Lv{game.nodes.find(n => n.id === node.id)?.level ?? 1} · 조우 {game.nodes.find(n => n.id === node.id)?.level ?? 1}/월</span>
                  {player && ownerOf(node.id) === player.id && (() => {
                    const cmd: Command = { type: 'upgrade-node', faction: player.id, nodeId: node.id }
                    const blocker = commandBlocker(game, cmd, content)
                    const cost = content.balance.capture.nodeLevelCosts[(game.nodes.find(n => n.id === node.id)?.level ?? 1) - 1]
                    return cost ? (
                      <button type="button" className="small" disabled={blocker !== null} title={blocker ?? undefined}
                        aria-label={`${node.name} 거점 레벨 올리기 (포켓달러 ${cost.pokedollar ?? 0})`} onClick={() => onCommand(cmd)}>
                        거점 Lv↑ {cost.pokedollar ?? 0}
                      </button>
                    ) : null
                  })()}
                  <span className="links">
                    → {links(node.id).map(l => `${nodeName(l.to)}${l.sea ? '(해로)' : ''}`).join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
