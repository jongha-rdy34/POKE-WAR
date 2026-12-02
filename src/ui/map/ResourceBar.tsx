/**
 * Resources with what they are for and the monthly balance (plan-phase7 M5, U9): berries show
 * income vs pokemon upkeep and warn when the stock will run out (stability −10 that month).
 */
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
  'evolution-stone': { icon: '💎', use: '돌 진화' },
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
            <small className={n < 0 ? 'neg' : 'pos'}>{n >= 0 ? '+' : ''}{n}/월</small>
            <small className="use">{r.id === 'berries' ? `유지비 ${upkeep}/월 (포켓몬 ${faction.pokemon.length})` : u.use}</small>
            {r.id === 'berries' && shortage && <small className="alert" role="status">부족 → 안정도 −{content.balance.unrest.monthly.berryShortage}</small>}
          </li>
        )
      })}
      <li><span className="icon" aria-hidden="true">📘</span><strong>도감 {faction.dex.length}종</strong></li>
    </ul>
  )
}
