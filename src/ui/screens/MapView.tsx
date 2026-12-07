/**
 * Main screen (plan-phase7 M1–M5, docs/design/07-playtest-1.md U1–U9): the world map is the screen.
 * Top: month, actions, resources with their monthly balance. Middle: the map with the tension and
 * stability overlay, and the card of the selected node (home by default) beside it; my squads under
 * the map (select one to see where it can move and attack). Bottom: tabs for squads, pokemon,
 * encounters, buildings, league / quest, and news.
 */
import { useMemo, useState, type KeyboardEvent } from 'react'
import type { ContentPack } from '../../content/load.ts'
import { calendar } from '../../core/turn.ts'
import type { Command, GameState, NodeId, BattleReplay } from '../../core/types.ts'
import { seaNeighbours } from '../../systems/conquest/squads.ts'
import { commandBlocker } from '../../systems/index.ts'
import { adjacentNodes } from '../../systems/league/army.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { Buildings } from '../panels/Buildings.tsx'
import { Encounters } from '../modals/Encounter.tsx'
import { League } from '../panels/League.tsx'
import { GameOver } from '../panels/GameOver.tsx'
import { Story } from '../panels/Story.tsx'
import { News } from '../panels/News.tsx'
import { Army } from '../panels/Army.tsx'
import { QuestPanel } from '../panels/QuestPanel.tsx'
import { Stability } from '../panels/Stability.tsx'
import { NodePanel } from '../map/NodePanel.tsx'
import { MapOverlay } from '../map/MapOverlay.tsx'
import { ResourceBar } from '../map/ResourceBar.tsx'
import { WorldMap, type MapHighlights } from '../map/WorldMap.tsx'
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
  /** Downloads the game as a JSON save file (S2). */
  onExport: () => void
  /** Save slot this game autosaves to. */
  slot?: number
  /** playtest-7 C6: the story screen is open (from the result panel or the ending modal). */
  story?: boolean
  onStory?: (open: boolean) => void
  onReplay?: (replay: BattleReplay, nodeId?: string) => void
}

const TABS = [
  { id: 'army', label: '포켓몬·부대' },
  { id: 'encounters', label: '조우' },
  { id: 'buildings', label: '건물' },
  { id: 'league', label: '리그·퀘스트' },
  { id: 'news', label: '소식지' },
] as const
type TabId = (typeof TABS)[number]['id']

export function MapView({ content, game, onNextMonth, onQuit, onCommand, onMockBattle, onChallenge, onExport, slot, story = false, onStory, onReplay }: Props) {
  const { year, month } = calendar(game, content.balance)
  const player = game.factions.find(f => f.controller === 'player')
  const [node, setNode] = useState<NodeId | null>(player?.homeNodeId ?? null)
  const [squadId, setSquadId] = useState<string | null>(player?.squads[0]?.id ?? null)
  const [tab, setTab] = useState<TabId>('army')
  const squad = player?.squads.find(q => q.id === squadId) ?? null

  // M2: where the selected squad can move (green) or attack (red) this month.
  const highlights = useMemo<MapHighlights>(() => {
    const move = new Set<NodeId>()
    const attack = new Set<NodeId>()
    if (!player || !squad || squad.voyage) return { move, attack }
    const ready = squad.pokemonIds.filter(id => { const p = player.pokemon.find(x => x.id === id); return p && canBattle(p, game.turn) })
    const units = ready.slice(0, 1).map(id => ({ pokemonId: id, role: 'assault' as const, cell: { x: 0, y: 0 } }))
    for (const n of new Set([...adjacentNodes(squad.nodeId, content), ...seaNeighbours(squad.nodeId, content)])) {
      if (commandBlocker(game, { type: 'move-squad', faction: player.id, squadId: squad.id, to: n }, content) === null) move.add(n)
      else if (units.length && commandBlocker(game, { type: 'invade', faction: player.id, squadId: squad.id, target: n, tactic: 'aggressive', units }, content) === null) attack.add(n)
    }
    return { move, attack }
  }, [player, squad, game, content])

  // playtest-5 I5: capital countdowns that concern the player (own capital lost, or an enemy capital held).
  const limit = content.balance.conquest.capitalRecoveryTurns
  const countdowns = player ? game.factions.filter(f => !f.defeated && f.capitalLostTurn !== null && (f.id === player.id || game.nodes.find(n => n.id === content.capitals[f.id])?.owner === player.id))
    .map(f => ({ id: f.id, mine: f.id === player.id, left: f.capitalLostTurn! + limit - game.turn, name: content.regions.find(r => r.id === f.id)?.name ?? f.id })) : []

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex(t => t.id === tab)
    const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i - 1 + TABS.length) % TABS.length : -1
    if (next < 0) return
    e.preventDefault()
    setTab(TABS[next]!.id)
    document.getElementById(`tab-${TABS[next]!.id}`)?.focus()
  }

  return (
    <section className="map-screen" aria-label="지도">
      <header className="turn-bar">
        <strong className="date">{year}년 차 {month}월</strong>
        <span>턴 {game.turn}{game.length === 'unlimited' ? '' : ` / ${game.length}`}</span>
        {game.status === 'ended' && <span className="ended">게임 종료</span>}
        {countdowns.map(c => (
          <span key={c.id} className={`countdown-badge${c.mine ? ' mine' : ''}`} role="status">
            {c.mine ? `⏳ 수도 탈환까지 ${c.left}개월` : `⏳ ${c.name} 수도 점령 유지 ${c.left}개월`}
          </span>
        ))}
        <span className="spacer" />
        {slot !== undefined && <span className="save-slot" aria-label="자동 저장 슬롯">자동 저장: 슬롯 {slot}</span>}
        <button type="button" onClick={onExport}>세이브 내보내기</button>
        {onMockBattle && <button type="button" onClick={onMockBattle} disabled={game.status === 'ended'}>모의 전투</button>}
        <button type="button" onClick={onQuit}>새 게임</button>
        <button type="button" className="primary" onClick={onNextMonth} disabled={game.status === 'ended'}>다음 달</button>
      </header>
      {player && <ResourceBar content={content} game={game} faction={player} />}
      <GameOver content={content} game={game} {...(onStory ? { onStory: () => onStory(true) } : {})} />
      {story && onStory && onReplay && game.status === 'ended' && <Story content={content} game={game} onReplay={onReplay} onClose={() => onStory(false)} />}

      <div className="map-main">
        <div className="map-frame">
          <WorldMap content={content} game={game} player={player?.id ?? null} selected={node} highlights={highlights} onSelect={setNode} />
          {player && <MapOverlay content={content} game={game} faction={player} />}
          <p className="map-legend" aria-hidden="true">
            <span><i className="lg land" />육로</span><span><i className="lg water" />수로</span><span><i className="lg sea" />해로</span>
            <span>★ 수도</span><span>⚓ 항구</span><span><b className="lg-gym">G</b> 체육관</span><span>🔒 닫힌 거점</span><span>🔥 반란·봉기</span><span>⚑ 아지트</span>
          </p>
          {player && (
            <div className="squad-bar" role="group" aria-label="내 부대 선택">
              {player.squads.length === 0 && <small>부대가 없습니다 — 부대 탭에서 편성하세요</small>}
              {player.squads.map((q, i) => (
                <button key={q.id} type="button" className={`squad-pill${squadId === q.id ? ' active' : ''}`} aria-pressed={squadId === q.id}
                  onClick={() => { setSquadId(q.id); setNode(q.voyage ? q.voyage.to : q.nodeId) }}>
                  {i + 1}부대 · {content.nodeIndex[q.nodeId]?.node.name}{q.voyage ? ' (항해 중)' : ''} · {q.pokemonIds.length}마리{q.movedTurn === game.turn ? ' · 행동함' : ''}
                </button>
              ))}
              {squad && !squad.voyage && <small className="hint">초록 테두리: 이동 {highlights.move.size}곳 · 빨강 테두리: 침공 {highlights.attack.size}곳</small>}
            </div>
          )}
        </div>
        <aside className="side">
          {player && node && <NodePanel content={content} game={game} me={player} node={node} squad={squad} onCommand={onCommand} onChallenge={onChallenge} onSelectSquad={setSquadId} />}
        </aside>
      </div>

      {player && (
        <div className="tabs">
          <div role="tablist" aria-label="정보" className="tab-list" onKeyDown={onTabKey}>
            {TABS.map(t => (
              <button key={t.id} id={`tab-${t.id}`} role="tab" type="button" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}>
                {t.label}{t.id === 'encounters' ? ` ${game.encounters.filter(e => e.faction === player.id).length}` : ''}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tab-panel">
            {tab === 'army' && <Army content={content} game={game} faction={player} onCommand={onCommand} />}
            {tab === 'encounters' && <Encounters content={content} game={game} faction={player} onCommand={onCommand} />}
            {tab === 'buildings' && <Buildings content={content} game={game} faction={player} onCommand={onCommand} />}
            {tab === 'league' && (
              <div className="two-col">
                <League content={content} game={game} faction={player} onChallenge={onChallenge} />
                <QuestPanel content={content} game={game} faction={player} onChallenge={onChallenge} />
              </div>
            )}
            {tab === 'news' && (
              <div className="two-col">
                <News content={content} game={game} />
                <Stability content={content} game={game} faction={player} />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
