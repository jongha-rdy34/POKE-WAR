/**
 * Buildings as cards (plan-phase7 M5, U4): what the building does now and at the next level is on
 * the card itself (no hover), with level pips, cost and the upgrade button.
 */
import { researchNodeDiscountAt, stoneAlternativePriceAt } from '../../systems/economy/buildings.ts'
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

const ICON: Record<string, string> = {
  'pokemon-center': '🏥', 'berry-farm': '🍓', 'friendly-shop': '🛒', 'training-ground': '🏋️', defense: '🛡️', 'research-lab': '🔬', exchange: '🔁',
}

/** One building's effect at `level` (0 = not built) as a short Korean phrase. */
/** `faction` decides region-specific effects (playtest-7 C3: Hoenn's research lab). */
export function buildingEffectText(id: string, level: number, content: ContentPack, faction?: Faction): string {
  if (level === 0) return '없음'
  const v = content.balance.buildings[id]?.effect[level - 1] ?? 0
  const pct = (x: number) => `${Math.round(x * 100)}%`
  switch (id) {
    case 'pokemon-center': return `월 회복 ${pct(content.balance.recovery.monthlyRate + v)}`
    case 'berry-farm': return `열매 +${v}/월`
    case 'friendly-shop': return `몬스터볼 +${v}/월 · 포획률 +${Math.round(level * content.balance.capture.shopBonusPerLevel * 100)}%p`
    case 'training-ground': return `훈련 슬롯 포켓몬 경험치 다음 레벨의 ${pct(v)}/월`
    case 'defense': return `본거지 받는 피해 −${pct(v)}`
    case 'research-lab': {
      // playtest-7 C3: cheaper stone alternative; Hoenn (stones are its specialty) cheaper node upgrades.
      const id = faction?.id ?? ''
      const node = researchNodeDiscountAt(id, level, content)
      return node ? `연구 Lv${v} · 거점 레벨 올리기 비용 −${Math.round(node * 100)}%`
        : `연구 Lv${v} · 돌 대신 ${stoneAlternativePriceAt(id, level, content)}₽`
    }
    case 'exchange': return `교환 진화 비용 ×${v}`
    default: return String(v)
  }
}

export function Buildings({ content, game, faction, onCommand }: Props) {
  const resourceName = (id: string) => content.resources.find(r => r.id === id)?.name ?? id
  const home = content.nodeIndex[faction.homeNodeId]?.node.name ?? faction.homeNodeId
  return (
    <section aria-labelledby="buildings-title">
      <h3 id="buildings-title">건물 <small>본거지: {home} · 배지 {faction.badges}</small></h3>
      <ul className="card-grid">
        {content.buildings.map(b => {
          const def = content.balance.buildings[b.id]!
          const level = buildingLevel(faction, b.id)
          const max = def.costs.length
          const cost = nextLevelCost(faction, b.id, content)
          const cmd: Command = { type: 'upgrade-building', faction: faction.id, building: b.id }
          const blocker = commandBlocker(game, cmd, content)
          const locked = faction.badges < def.unlockBadges
          return (
            <li key={b.id} className={`card building-card${locked ? ' locked' : ''}`}>
              <header>
                <span className="icon" aria-hidden="true">{ICON[b.id] ?? '🏠'}</span>
                <strong>{b.name}</strong>
                <span className="pips" aria-label={`레벨 ${level} / ${max}`}>{Array.from({ length: max }, (_, i) => <i key={i} className={i < level ? 'on' : ''} />)}</span>
              </header>
              <p className="effect"><span>지금</span> {buildingEffectText(b.id, level, content, faction)}</p>
              {level < max && <p className="effect next"><span>다음</span> {buildingEffectText(b.id, level + 1, content, faction)}</p>}
              <footer>
                {locked ? <small>🔒 배지 {def.unlockBadges}개 필요</small> : cost ? (
                  <>
                    <button type="button" disabled={blocker !== null} onClick={() => onCommand(cmd)} aria-describedby={blocker ? `why-${b.id}` : undefined}
                      aria-label={`${b.name} ${level === 0 ? '건설' : '업그레이드'}`}>
                      {level === 0 ? '건설' : '업그레이드'} · {Object.entries(cost).map(([k, v]) => `${resourceName(k)} ${v}`).join(', ')}
                    </button>
                    <Reason id={`why-${b.id}`} reason={blocker} />
                  </>
                ) : <small>최대 레벨</small>}
              </footer>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
