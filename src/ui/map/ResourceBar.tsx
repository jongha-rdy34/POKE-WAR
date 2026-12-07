/**
 * Resources with what they are for and the monthly balance (plan-phase7 M5, U9): berries show
 * income vs pokemon upkeep and warn when the stock will run out (stability −10 that month).
 */
import { stoneAlternativePrice } from '../../systems/economy/buildings.ts'
import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState } from '../../core/types.ts'
import { buildingYield } from '../../systems/economy/buildings.ts'
import { factionIncome } from '../../systems/economy/income.ts'

const USE: Record<string, { icon: string; use: string }> = {
  pokedollar: { icon: '₽', use: '건물·거점 레벨·진화 비용' },
  berries: { icon: '🍓', use: '포켓몬 유지비' },
  pokeballs: { icon: '◓', use: '포획 1회에 1개' },
  'rare-candy': { icon: '🍬', use: '레벨 +1' },
  apricorn: { icon: '🌰', use: '지역 특산물' },
  honey: { icon: '🍯', use: '지역 특산물' },
  'evolution-stone': { icon: '💎', use: '돌 진화' },
}

/** Longer explanations behind each "?" (playtest-4 U4), numbers from balance. */
function help(id: string, content: ContentPack, faction: Faction): string {
  const E = content.balance.evolution
  const stone = stoneAlternativePrice(faction, content)
  switch (id) {
    case 'pokedollar': return `건물을 짓고 올리거나 거점 레벨을 올릴 때, 돌 진화(돌이 없을 때 ${stone}₽)와 교류 진화(${E.tradePokedollar}₽)에 씁니다. 매달 수입이 들어오고, 체육관·리그 도전에서 지면 일부를 잃습니다.`
    case 'berries': return `포켓몬 한 마리마다 매달 ${content.balance.economy.upkeep.berriesPerPokemon}개를 먹습니다. 모자라면 그달 안정도가 ${content.balance.unrest.monthly.berryShortage} 떨어집니다. 열매 농장을 올리면 수입이 늘어납니다.`
    case 'pokeballs': return '조우한 야생 포켓몬을 잡을 때 한 번에 1개를 씁니다. 매달 들어오고 체육관 보상으로도 얻습니다.'
    case 'rare-candy': return '하나에 포켓몬 한 마리의 레벨을 바로 1 올립니다. 포켓몬·부대 화면의 카드에서 개수를 골라 한 번에 여러 개 쓸 수 있습니다.'
    case 'apricorn': return '성도의 지역 특산물로 매달 조금씩 들어옵니다. 지금은 모아 두는 자원입니다.'
    case 'honey': return '신오의 지역 특산물로 매달 조금씩 들어옵니다. 지금은 모아 두는 자원입니다(쓰임은 신오 트레이너와 함께 정함).'
    case 'evolution-stone': return `돌 진화 한 번에 ${E.stoneCost}개를 씁니다. 없으면 ${stone}₽로 대신 진화할 수 있습니다.`
    case 'dex': return '지금까지 얻은 포켓몬 종류 수입니다. 판이 끝날 때 점수에 들어갑니다.'
    default: return ''
  }
}

/** "?" next to a resource: its use in a sentence or two (details/summary: keyboard and screen reader friendly). */
function Help({ id, name, content, faction }: { id: string; name: string; content: ContentPack; faction: Faction }) {
  const text = help(id, content, faction)
  if (!text) return null
  return (
    <details className="res-help">
      <summary aria-label={`${name} 설명`}>?</summary>
      <p>{text}</p>
    </details>
  )
}

export function ResourceBar({ content, game, faction }: { content: ContentPack; game: GameState; faction: Faction }) {
  const income = factionIncome(game, faction, content, buildingYield)
  const upkeep = faction.pokemon.length * content.balance.economy.upkeep.berriesPerPokemon
  const berries = faction.resources.berries ?? 0
  const net = (id: string) => (income[id] ?? 0) - (id === 'berries' ? upkeep : 0)
  const shortage = berries + (income.berries ?? 0) < upkeep
  return (
    <ul className="resource-bar" aria-label="내 자원 (월 수지)">
      {content.resources.filter(r => r.kind === 'common' || (faction.resources[r.id] ?? 0) > 0 || (income[r.id] ?? 0) > 0).map(r => {
        const n = net(r.id)
        const u = USE[r.id] ?? { icon: '•', use: '' }
        return (
          <li key={r.id} className={r.id === 'berries' && shortage ? 'warn' : ''}>
            <span className="icon" aria-hidden="true">{u.icon}</span>
            <strong>{r.name} {faction.resources[r.id] ?? 0}</strong>
            <Help faction={faction} id={r.id} name={r.name} content={content} />
            <small className={n < 0 ? 'neg' : 'pos'}>{n >= 0 ? '+' : ''}{n}/월</small>
            <small className="use">{r.id === 'berries' ? `유지비 ${upkeep}/월 (포켓몬 ${faction.pokemon.length})` : u.use}</small>
            {r.id === 'berries' && shortage && <small className="alert" role="status">부족 → 안정도 −{content.balance.unrest.monthly.berryShortage}</small>}
          </li>
        )
      })}
      <li><span className="icon" aria-hidden="true">📘</span><strong>도감 {faction.dex.length}종</strong><Help faction={faction} id="dex" name="도감" content={content} /></li>
    </ul>
  )
}
