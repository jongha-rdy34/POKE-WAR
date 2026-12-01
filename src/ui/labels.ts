/** Korean labels for UI only (content keeps ids). */
import type { ContentPack } from '../content/load.ts'
import { movesForSpecies } from '../content/moves.ts'
import type { PokemonType, Species } from '../content/schema.ts'

export const TYPE_KO: Record<PokemonType, string> = {
  normal: '노말', fire: '불꽃', water: '물', grass: '풀', electric: '전기', ice: '얼음', fighting: '격투', poison: '독', ground: '땅',
  flying: '비행', psychic: '에스퍼', bug: '벌레', rock: '바위', ghost: '고스트', dragon: '드래곤', dark: '악', steel: '강철', fairy: '페어리',
}

/** "불꽃·비행 · 불대문자, 에어슬래시 · Lv36 → 리자몽" style summary (backlog [4단계] 포켓몬 정보). */
export function speciesInfo(species: Species, content: ContentPack, champion = false): { types: string; moves: string; evolution: string } {
  const types = species.types.map(t => TYPE_KO[t]).join('·')
  const moves = movesForSpecies(species, content, champion).map(id => content.moves[id]?.name.ko ?? id).join(', ')
  const evolution = species.evolution.to.map(l => {
    const to = content.species[l.species]?.name.ko ?? l.species
    switch (l.trigger) {
      case 'level': return `Lv${l.minLevel} → ${to}`
      case 'stone': return `진화의 돌 → ${to}`
      case 'trade': return `교류 시설 → ${to}`
      case 'other': return `${l.conditions?.friendship ? '함께한 기간' : '특수 조건'}${l.conditions?.timeOfDay ? (l.conditions.timeOfDay === 'day' ? '·낮' : '·밤') : ''} → ${to}`
    }
  }).join(' / ')
  return { types, moves, evolution: evolution || (species.evolution.stage === 1 ? '진화하지 않음' : '최종 진화') }
}

/** Gender mark for lists (SPEC-delta-exp-gender §2); genderless shows "무성". */
export const GENDER_LABEL = {
  male: { mark: '♂', name: '수컷' },
  female: { mark: '♀', name: '암컷' },
  genderless: { mark: '–', name: '무성' },
} as const
