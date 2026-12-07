/** Korean labels for UI only (content keeps ids). */
import type { ContentPack } from '../content/load.ts'
import { battleMovesFor, moveView } from '../content/moves.ts'
import type { PokemonType, Species } from '../content/schema.ts'
import { requiredFriendshipMonths } from '../systems/roster/special-evolution.ts'

export const TYPE_KO: Record<PokemonType, string> = {
  normal: '노말', fire: '불꽃', water: '물', grass: '풀', electric: '전기', ice: '얼음', fighting: '격투', poison: '독', ground: '땅',
  flying: '비행', psychic: '에스퍼', bug: '벌레', rock: '바위', ghost: '고스트', dragon: '드래곤', dark: '악', steel: '강철', fairy: '페어리',
}

const STONE_KO: Record<string, string> = {
  'fire-stone': '불꽃의돌', 'water-stone': '물의돌', 'thunder-stone': '천둥의돌', 'leaf-stone': '리프의돌', 'moon-stone': '달의돌',
  'sun-stone': '태양의돌', 'shiny-stone': '빛의돌', 'dusk-stone': '어둠의돌', 'dawn-stone': '각성의돌', 'ice-stone': '얼음의돌',
}

/**
 * One evolution as this game runs it (playtest-4 U3): levels, the game's stand-ins for friendship
 * (months held + a level), day / night (odd / even months) and move / item / partner conditions
 * (a level), and what stone and trade evolutions cost. `research`: the research lab level, which
 * shortens the friendship wait.
 */
/** `stonePrice`: the faction's stone alternative after its research discount (playtest-7 C3). */
export function evolutionText(l: Species['evolution']['to'][number], content: ContentPack, research: number, stonePrice: number): string {
  const E = content.balance.evolution
  const to = content.species[l.species]?.name.ko ?? l.species
  switch (l.trigger) {
    case 'level': return `Lv${l.minLevel} → ${to}`
    case 'stone': return `${l.item ? `${STONE_KO[l.item] ?? '진화의 돌'} 자리에 ` : ''}진화의 돌 ${E.stoneCost}개 또는 ${stonePrice}₽ → ${to}`
    case 'trade': return `교류 시설 + ${E.tradePokedollar}₽ → ${to}`
    case 'other': {
      const c = l.conditions
      if (!c) return `특수 조건 → ${to}`
      const parts: string[] = []
      if (c.friendship) parts.push(`보유 ${requiredFriendshipMonths(research, content.balance)}개월 + Lv${E.friendshipMinLevel}`)
      if (c.timeOfDay) parts.push((c.timeOfDay === 'day') === (E.dayMonths === 'odd') ? '홀수 달' : '짝수 달')
      if (c.knownMove || c.heldItem || c.partySpecies) parts.push(`Lv${E.conditionLevel}`)
      return `${parts.join(' · ') || '특수 조건'} → ${to}`
    }
  }
}

/** "불꽃·비행 · 불대문자, 에어슬래시 · Lv36 → 리자몽" style summary (backlog [4단계] 포켓몬 정보). */
/** Codex #10 N5: research level and stone price are required — a missing one used to show the undiscounted price. */
export function speciesInfo(species: Species, content: ContentPack, champion: boolean, research: number, stonePrice: number): { types: string; moves: string; evolution: string } {
  const types = species.types.map(t => TYPE_KO[t]).join('·')
  const moves = battleMovesFor(species, content, champion).map(m => moveView(m.id, content)?.name ?? m.id).join(', ')
  const evolution = species.evolution.to.map(l => evolutionText(l, content, research, stonePrice)).join(' / ')
  return { types, moves, evolution: evolution || (species.evolution.stage === 1 ? '진화하지 않음' : '최종 진화') }
}

/** Gender mark for lists (SPEC-delta-exp-gender §2); genderless shows "무성". */
export const GENDER_LABEL = {
  male: { mark: '♂', name: '수컷' },
  female: { mark: '♀', name: '암컷' },
  genderless: { mark: '–', name: '무성' },
} as const
