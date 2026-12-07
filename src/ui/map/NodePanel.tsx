/**
 * Card for the selected map node (plan-phase7 M2, M3, U3, U6): owner and status, why a closed node is
 * closed, the gym card (leader, type, entry sprites and levels), a special boss there, the forces
 * holding it (scouting) and what the selected squad can do here (move, invade, challenge).
 */
import { nodeLevelCost } from '../../systems/economy/buildings.ts'
import type { ContentPack } from '../../content/load.ts'
import type { Command, Faction, GameState, NodeId, Squad } from '../../core/types.ts'
import { seaNeighbours } from '../../systems/conquest/squads.ts'
import { commandBlocker } from '../../systems/index.ts'
import { adjacentNodes } from '../../systems/league/army.ts'
import { validateGym } from '../../systems/league/challenge.ts'
import { gymTeam } from '../../systems/league/teams.ts'
import { encounterOdds, openNodes } from '../../systems/roster/capture.ts'
import { canBattle } from '../../systems/roster/recovery.ts'
import { availableBosses, bossApproach } from '../../systems/trainers/quests.ts'
import { Reason } from '../components/Reason.tsx'
import { TrainerPortrait } from '../components/TrainerPortrait.tsx'
import { TypeMark } from '../components/TypeMark.tsx'
import { Scouting } from '../panels/Scouting.tsx'
import type { BattlePurpose } from '../store.ts'
import { FACTION_COLOR, factionLabel } from './colors.ts'
import { Sprite } from './Sprite.tsx'

interface Props {
  content: ContentPack
  game: GameState
  me: Faction
  node: NodeId
  squad: Squad | null
  onCommand: (cmd: Command) => void
  onChallenge: (purpose: BattlePurpose) => void
  onSelectSquad: (id: string) => void
}

const probeFor = (me: Faction, squad: Squad, turn: number) =>
  squad.pokemonIds.filter(id => { const p = me.pokemon.find(x => x.id === id); return p && canBattle(p, turn) }).slice(0, 1)
    .map(id => ({ pokemonId: id, role: 'assault' as const, cell: { x: 0, y: 0 } }))

export function NodePanel({ content, game, me, node, squad, onCommand, onChallenge, onSelectSquad }: Props) {
  const info = content.nodeIndex[node]!
  const state = game.nodes.find(n => n.id === node)!
  const owner = state.owner
  const name = (id: string) => content.nodeIndex[id]?.node.name ?? id
  const gyms = Object.values(content.leagues).flatMap(l => l.gyms)
  const gym = gyms.find(g => g.nodeId === node)
  const force = game.rebellions.find(r => r.nodeId === node)
  const mySquads = me.squads.filter(q => q.nodeId === node && !q.voyage)
  const others = game.factions.filter(f => f.id !== me.id).flatMap(f => f.squads.filter(q => q.nodeId === node && !q.voyage).map(q => ({ f, q })))
  const open = owner === me.id && openNodes(game, me.id, content).has(node)
  const closedBy = owner === me.id && !open
    ? (gym ? [gym] : gyms.filter(g => adjacentNodes(node, content).includes(g.nodeId)))
    : []
  const boss = availableBosses(game, me.id, content).find(b => b.nodeId === node)
  // Phase 15 T1: the Creator's Trial can be challenged from the nodes next to it too.
  const bossSquads = boss ? me.squads.filter(q => !q.voyage && bossApproach(boss.boss, boss.nodeId, content).includes(q.nodeId)) : []
  const encounters = content.encounters[node]?.length ? state.level : 0

  // Selected squad's options here.
  const moveCmd: Command | null = squad && !squad.voyage && squad.nodeId !== node ? { type: 'move-squad', faction: me.id, squadId: squad.id, to: node } : null
  const moveBlock = moveCmd ? commandBlocker(game, moveCmd, content) : null
  const probe = squad ? probeFor(me, squad, game.turn) : []
  const invadeCmd: Command | null = squad && !squad.voyage && squad.nodeId !== node && (owner !== me.id || force?.against === me.id)
    ? { type: 'invade', faction: me.id, squadId: squad.id, target: node, tactic: 'aggressive', units: probe } : null
  const invadeBlock = invadeCmd ? (probe.length ? commandBlocker(game, invadeCmd, content) : 'choose at least one pokemon') : null
  // Only nodes next to the squad get its move / invade buttons (others would always be refused).
  const near = !!squad && !squad.voyage && [...adjacentNodes(squad.nodeId, content), ...seaNeighbours(squad.nodeId, content)].includes(node)
  const upgrade: Command = { type: 'upgrade-node', faction: me.id, nodeId: node }
  const upgradeBlock = owner === me.id ? commandBlocker(game, upgrade, content) : null

  return (
    <section className="card node-card" aria-labelledby="node-title" style={{ borderTopColor: owner ? FACTION_COLOR[owner] : '#9aa3b2' }}>
      <h3 id="node-title">
        {info.node.name}
        <small> {factionLabel(owner, content)}{info.node.capital ? ' · ★수도' : ''}{info.node.port ? ' · ⚓항구' : ''}</small>
      </h3>
      <dl className="stats">
        <div><dt>지역</dt><dd>{content.regions.find(r => r.id === info.regionId)?.name}</dd></div>
        <div><dt>거점 Lv</dt><dd>{state.level}</dd></div>
        {owner === me.id && <div><dt>조우</dt><dd>{open ? `${encounters}/월` : '🔒 닫힘'}</dd></div>}
      </dl>
      {closedBy.length > 0 && <p className="closed-note">🔒 {closedBy.map(g => `${name(g.nodeId)} 체육관`).join(' 또는 ')} 클리어 시 개방</p>}
      {owner === me.id && (
        <p>
          <button type="button" className="small" disabled={upgradeBlock !== null} aria-describedby={upgradeBlock ? `why-up-${node}` : undefined} onClick={() => onCommand(upgrade)}>
            거점 레벨 올리기 ({nodeLevelCost(me, state.level, content)?.pokedollar ?? '-'}₽)
          </button>
          <Reason id={`why-up-${node}`} reason={upgradeBlock} />
        </p>
      )}

      {(content.encounters[node]?.length ?? 0) > 0 && (() => {
        // playtest-2 C1/C3: who appears here and how often; wanted species (max 3) on my open nodes.
        const bySpecies = new Map<string, { chance: number; min: number; max: number; wanted: boolean }>()
        for (const o of encounterOdds(game, me.id, node, content)) {
          const x = bySpecies.get(o.species)
          bySpecies.set(o.species, x ? { chance: x.chance + o.chance, min: Math.min(x.min, o.minLevel), max: Math.max(x.max, o.maxLevel), wanted: x.wanted || o.wanted } : { chance: o.chance, min: o.minLevel, max: o.maxLevel, wanted: o.wanted })
        }
        const rows = [...bySpecies.entries()].sort((a, b) => b[1].chance - a[1].chance)
        const wanted = me.wanted[node] ?? []
        const W = content.balance.capture.wantedMax
        const toggle = (sp: string) => onCommand({ type: 'set-wanted', faction: me.id, nodeId: node, species: wanted.includes(sp) ? wanted.filter(x => x !== sp) : [...wanted, sp] })
        return (
          <details className="enc-table" open={owner === me.id}>
            <summary>출현 포켓몬 {rows.length}종{open ? ` · 원티드 ${wanted.length}/${W} (확률 ×${content.balance.capture.wantedWeight})` : ''}</summary>
            <ul>
              {rows.map(([sp, r]) => (
                <li key={sp} className={r.wanted ? 'wanted' : ''}>
                  <Sprite species={sp} content={content} size={28} />
                  <span>{content.species[sp]?.name.ko ?? sp}</span>
                  <small>{(r.chance * 100).toFixed(r.chance < 0.01 ? 1 : 0)}%</small>
                  {open && (
                    <label className="wanted-toggle">
                      <input type="checkbox" checked={r.wanted} disabled={!r.wanted && wanted.length >= W}
                        aria-label={`${content.species[sp]?.name.ko ?? sp} 원티드`} onChange={() => toggle(sp)} />★
                    </label>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )
      })()}

      {gym && (() => {
        const team = gymTeam(gym, me.badges, me.trainerId, content.balance)
        const beaten = me.league.gymsBeaten.includes(gym.id)
        return (
          <article className="gym-card" aria-label={`${name(gym.nodeId)} 체육관`}>
            <header>
              <TrainerPortrait name={team.leader} size={40} />
              <TypeMark type={team.type} />
              <strong>관장 {team.leader}</strong>
              {beaten ? <span className="tag capital">배지 획득</span> : <small>배지 {gym.unlockBadges}개 이후 · 지금 단계 Lv{team.members[0]?.level}~{team.members.at(-1)?.level}</small>}
            </header>
            <ul className="sprite-row">
              {team.members.map((m, i) => (
                <li key={i}><Sprite species={m.species} content={content} size={56} side="enemy" /><small>Lv{m.level}</small></li>
              ))}
            </ul>
            {!beaten && owner === me.id && (
              <div className="actions">
                {mySquads.length === 0 && <small className="blocker">부대가 이 거점에 있어야 도전할 수 있습니다</small>}
                {mySquads.map(q => {
                  const reason = validateGym(game, { type: 'challenge-gym', faction: me.id, gymId: gym.id, squadId: q.id, tactic: 'aggressive', units: probeFor(me, q, game.turn) }, content)
                  return (
                    <span key={q.id}>
                      <button type="button" className="primary small" disabled={reason !== null} aria-describedby={reason ? `why-g-${q.id}` : undefined}
                        onClick={() => onChallenge({ kind: 'gym', gymId: gym.id, squadId: q.id })}>
                        {me.squads.indexOf(q) + 1}부대로 도전
                      </button>
                      <Reason id={`why-g-${q.id}`} reason={reason} />
                    </span>
                  )
                })}
              </div>
            )}
          </article>
        )
      })()}

      {boss && (
        <article className="gym-card boss-card" aria-label={`특수 보스 ${boss.boss.name}`}>
          <header><strong>특수 보스 {boss.boss.name}</strong><small>{boss.boss.levelOffset !== undefined ? `주력 평균 +${boss.boss.levelOffset}` : `Lv${content.balance.quests.bossLevels[0]}~${content.balance.quests.bossLevels[1]}`}{boss.boss.oneShot ? ' · 단 한 번의 승부(6마리)' : ''}</small></header>
          {boss.boss.oneShot && <p><small>이기든 지든 쓰러뜨린 수에 따라 보상을 고르고, 부대는 사라집니다. 이웃 거점의 부대로도 도전할 수 있습니다.</small></p>}
          <div className="actions">
            {bossSquads.length === 0 && <small className="blocker">{boss.boss.approach === 'adjacent' ? '부대가 이 거점이나 이웃 거점에 있어야 도전할 수 있습니다' : '부대가 이 거점에 있어야 도전할 수 있습니다'}</small>}
            {bossSquads.map(q => {
              const reason = commandBlocker(game, { type: 'challenge-boss', faction: me.id, bossId: boss.boss.id, squadId: q.id, tactic: 'aggressive', units: probeFor(me, q, game.turn) }, content)
              return (
                <span key={q.id}>
                  <button type="button" className="danger small" disabled={reason !== null} onClick={() => onChallenge({ kind: 'boss', bossId: boss.boss.id, squadId: q.id })}>{me.squads.indexOf(q) + 1}부대로 도전</button>
                  <Reason id={`why-b-${q.id}`} reason={reason} />
                </span>
              )
            })}
          </div>
        </article>
      )}

      {(force || (owner !== me.id)) && <Scouting content={content} game={game} target={node} />}

      {(mySquads.length > 0 || others.length > 0) && (
        <div className="here">
          {mySquads.map(q => (
            <button key={q.id} type="button" className={`squad-pill${squad?.id === q.id ? ' active' : ''}`} aria-pressed={squad?.id === q.id} onClick={() => onSelectSquad(q.id)}>
              {me.squads.indexOf(q) + 1}부대 · {q.pokemonIds.length}마리
            </button>
          ))}
          {others.map(({ f, q }) => <span key={q.id} className="squad-pill enemy" style={{ borderColor: FACTION_COLOR[f.id] }}>{content.regions.find(r => r.id === f.id)?.name} 부대 {q.pokemonIds.length}마리</span>)}
        </div>
      )}

      {squad && near && (moveCmd || invadeCmd) && (
        <div className="actions squad-actions" aria-label={`${me.squads.indexOf(squad) + 1}부대 행동`}>
          {moveCmd && owner === me.id && !force && (
            <span>
              <button type="button" disabled={moveBlock !== null} aria-describedby={moveBlock ? 'why-move' : undefined} onClick={() => onCommand(moveCmd)}>
                → {me.squads.indexOf(squad) + 1}부대 이동
              </button>
              <Reason id="why-move" reason={moveBlock} />
            </span>
          )}
          {invadeCmd && (
            <span>
              <button type="button" className="danger" disabled={invadeBlock !== null} aria-describedby={invadeBlock ? 'why-inv' : undefined}
                onClick={() => onChallenge({ kind: 'invasion', squadId: squad.id, target: node })}>
                ⚔ {me.squads.indexOf(squad) + 1}부대로 침공
              </button>
              <Reason id="why-inv" reason={invadeBlock} />
            </span>
          )}
        </div>
      )}
    </section>
  )
}
