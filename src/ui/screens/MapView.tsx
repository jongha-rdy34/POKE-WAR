import type { ContentPack } from '../../content/load.ts'
import { calendar } from '../../core/turn.ts'
import type { Command, GameState } from '../../core/types.ts'
import { commandBlocker } from '../../systems/index.ts'
import { Reason } from '../components/Reason.tsx'
import { Buildings } from '../panels/Buildings.tsx'
import { Encounters } from '../modals/Encounter.tsx'
import { adjacentNodes } from '../../systems/league/army.ts'
import { League } from '../panels/League.tsx'
import { GameOver } from '../panels/GameOver.tsx'
import { News } from '../panels/News.tsx'
import { Roster } from '../panels/Roster.tsx'
import { Squads } from '../panels/Squads.tsx'
import { Stability } from '../panels/Stability.tsx'
import { QuestPanel } from '../panels/QuestPanel.tsx'
import type { BattlePurpose } from '../store.ts'

interface Props {
  content: ContentPack
  game: GameState
  onNextMonth: () => void
  onQuit: () => void
  onCommand: (cmd: Command) => void
  /** Dev only (`?dev=1`): mock battles are hidden from normal play (review N13). */
  onMockBattle?: () => void
  onChallenge: (purpose: BattlePurpose) => void
}

export function MapView({ content, game, onNextMonth, onQuit, onCommand, onMockBattle, onChallenge }: Props) {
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
        {onMockBattle && <button type="button" onClick={onMockBattle} disabled={game.status === 'ended'}>모의 전투</button>}
        <button type="button" onClick={onQuit}>새 게임</button>
      </header>

      {player && (
        <p className="resources" aria-label="내 자원">
          {regionName(player.id)} · {trainerName(player.trainerId)} ·{' '}
          {content.resources.map(r => `${r.name} ${player.resources[r.id] ?? 0}`).join(' · ')} · 도감 {player.dex.length}종
        </p>
      )}

      <GameOver content={content} game={game} />
      <News content={content} game={game} />
      {player && <Encounters content={content} game={game} faction={player} onCommand={onCommand} />}
      {player && <Roster content={content} game={game} faction={player} onCommand={onCommand} />}
      {player && <League content={content} game={game} faction={player} onChallenge={onChallenge} />}
      {player && <QuestPanel content={content} game={game} faction={player} onChallenge={onChallenge} />}
      {player && <Stability content={content} game={game} faction={player} />}
      {player && <Squads content={content} game={game} faction={player} onCommand={onCommand} onInvade={onChallenge} />}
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
                  {game.factions.filter(f => f.armyNodeId === node.id).map(f => (
                    <span key={f.id} className="tag army">본대: {trainerName(f.trainerId)}</span>
                  ))}
                  {game.rebellions.filter(r => r.nodeId === node.id).map(r => (
                    <span key={r.id} className="tag rebels">{r.kind === 'rebels' || r.kind === 'hideout' ? `${content.rebels.find(g => g.id === r.group)?.name ?? r.group}${r.kind === 'hideout' ? ' 아지트' : ''}` : r.kind === 'great-uprising' ? '대봉기' : '소봉기'}{r.legend ? `(${content.species[r.legend]?.name.ko})` : ''} {r.units.length}마리</span>
                  ))}
                  {game.factions.flatMap(f => f.squads.filter(s => s.nodeId === node.id && !s.voyage).map(s => ({ f, s }))).map(({ f, s }) => (
                    <span key={s.id} className={`tag squad${f.id === player?.id ? ' mine' : ''}`}>
                      부대: {regionName(f.id)} {s.pokemonIds.length}마리
                    </span>
                  ))}
                  {player && player.armyMovedTurn !== game.turn && adjacentNodes(player.armyNodeId, content).includes(node.id) && ownerOf(node.id) === player.id && (
                    <button type="button" className="small" aria-label={`본대를 ${node.name}(으)로 이동`} onClick={() => onCommand({ type: 'move-army', faction: player.id, to: node.id })}>
                      본대 이동
                    </button>
                  )}
                  <span className="owner">소유: {regionName(ownerOf(node.id))}</span>
                  <span className="owner">Lv{game.nodes.find(n => n.id === node.id)?.level ?? 1} · 조우 {game.nodes.find(n => n.id === node.id)?.level ?? 1}/월</span>
                  {player && ownerOf(node.id) === player.id && (() => {
                    const cmd: Command = { type: 'upgrade-node', faction: player.id, nodeId: node.id }
                    const blocker = commandBlocker(game, cmd, content)
                    const cost = content.balance.capture.nodeLevelCosts[(game.nodes.find(n => n.id === node.id)?.level ?? 1) - 1]
                    return cost ? (
                      <>
                        <button type="button" className="small" disabled={blocker !== null} aria-describedby={blocker ? `why-node-${node.id}` : undefined}
                          aria-label={`${node.name} 거점 레벨 올리기 (포켓달러 ${cost.pokedollar ?? 0})`} onClick={() => onCommand(cmd)}>
                          거점 Lv↑ {cost.pokedollar ?? 0}
                        </button>
                        <Reason id={`why-node-${node.id}`} reason={blocker} />
                      </>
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
