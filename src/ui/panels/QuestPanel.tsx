import type { ContentPack } from '../../content/load.ts'
import type { QuestStep } from '../../content/schema.ts'
import type { Faction, GameState } from '../../core/types.ts'
import { commandBlocker } from '../../systems/index.ts'
import { availableBosses, bossApproach, questOf } from '../../systems/trainers/quests.ts'
import { Reason } from '../components/Reason.tsx'
import type { BattlePurpose } from '../store.ts'

const ITEM_KO: Record<string, string> = { 'red-orb': '주홍구슬', 'blue-orb': '쪽빛구슬' }

function stepText(step: QuestStep, content: ContentPack, f: Faction): string {
  const boss = (id: string) => content.bosses.find(b => b.id === id)?.name ?? id
  switch (step.type) {
    case 'forced-hideouts': return `${content.rebels.find(g => g.id === step.group)?.name ?? step.group} 아지트 진압 (${step.nodes.map(n => content.nodeIndex[n]?.node.name ?? n).join(', ')}, ${content.balance.trainers[f.trainerId]?.rocketHideoutEventTurn ?? 1}월에 발생)`
    case 'elite-four-any': return '사천왕 1명 이상 격파'
    case 'elite-four-cleared': return '사천왕 전원 격파'
    case 'champion': return '챔피언 달성'
    case 'research-lab': return `연구 시설 Lv${content.balance.trainers[f.trainerId]?.questResearchLevel ?? 3} 이상`
    case 'defeat-bosses': return `특수 보스 격파: ${step.bosses.map(boss).join(', ')}`
    case 'offer-item': return `${ITEM_KO[step.item] ?? step.item}을(를) 제단에 바친다(얻으면 자동)`
  }
}

/** Quest progress and special boss challenges (R-5). */
export function QuestPanel({ content, game, faction, onChallenge }: { content: ContentPack; game: GameState; faction: Faction; onChallenge: (p: BattlePurpose) => void }) {
  const quest = questOf(faction, content)
  if (!quest || !faction.quest) return null
  // Phase 15: a picked reward (Creator's Trial) has no single species.
  const reward = quest.reward ? content.species[quest.reward]?.name.ko ?? quest.reward : '쓰러뜨린 수에 따라 고름'
  const bosses = availableBosses(game, faction.id, content)
  const probe = faction.pokemon.slice(0, 1).map(p => ({ pokemonId: p.id, role: 'assault' as const, cell: { x: 0, y: 0 } }))
  return (
    <section className="panel" aria-labelledby="quest-title">
      <h3 id="quest-title">퀘스트: {quest.name} <small>보상 {reward}{quest.reward && game.legends[quest.reward] && game.legends[quest.reward] !== faction.id ? ' (이미 주인 있음 → 이상한사탕으로 대체)' : ''}</small></h3>
      <ol className="quest-steps">
        {quest.steps.map((st, i) => (
          <li key={i} className={i < faction.quest!.step ? 'done' : i === faction.quest!.step ? 'current' : ''} aria-current={i === faction.quest!.step ? 'step' : undefined}>
            {i < faction.quest!.step ? '✔ ' : ''}{stepText(st, content, faction)}
          </li>
        ))}
      </ol>
      {faction.quest.done && <p role="status">퀘스트 완료!</p>}
      {faction.quest.items.length > 0 && <p>지닌 아이템: {faction.quest.items.map(i => ITEM_KO[i] ?? i).join(', ')}</p>}
      {bosses.map(({ boss, nodeId }) => {
        // R4: a squad standing on the boss node challenges it (phase 15: or next to it, for the Creator's Trial).
        const from = bossApproach(boss, nodeId, content)
        const squad = faction.squads.find(q => from.includes(q.nodeId) && !q.voyage)
        const blocker = squad ? commandBlocker(game, { type: 'challenge-boss', faction: faction.id, bossId: boss.id, squadId: squad.id, tactic: 'aggressive', units: probe.filter(u => squad.pokemonIds.includes(u.pokemonId)) }, content) : boss.approach === 'adjacent' ? '부대가 그 거점이나 이웃 거점에 있어야 합니다' : '부대가 보스 거점에 있어야 합니다'
        const why = `why-boss-${boss.id}`
        return (
          <p key={boss.id}>
            <button type="button" className="danger" disabled={blocker !== null} aria-describedby={blocker ? why : undefined}
              onClick={() => squad && onChallenge({ kind: 'boss', bossId: boss.id, squadId: squad.id })}>
              특수 보스 {boss.name} 도전 ({content.nodeIndex[nodeId]?.node.name})
            </button>{' '}
            <Reason id={why} reason={blocker} />
          </p>
        )
      })}
    </section>
  )
}
