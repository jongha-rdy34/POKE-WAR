import type { ContentPack } from '../content/load.ts'
import type { GameState } from '../core/types.ts'
import { gymTeam } from '../systems/league/teams.ts'
import type { BattlePurpose } from './store.ts'

/** Title/description for the pre-battle screen. */
export function battleTexts(purpose: BattlePurpose, game: GameState, content: ContentPack): { title: string; description: string } {
  const player = game.factions.find(f => f.controller === 'player')!
  switch (purpose.kind) {
    case 'mock':
      return { title: '모의 전투 준비', description: '내 거점 출현표에서 뽑은 샘플 부대와 싸웁니다(개발용).' }
    case 'gym': {
      const gym = Object.values(content.leagues).flatMap(l => l.gyms).find(g => g.id === purpose.gymId)!
      const team = gymTeam(gym, player.badges, player.trainerId, content.balance)
      return {
        title: `체육관 도전: ${content.nodeIndex[gym.nodeId]?.node.name} · ${team.leader}`,
        description: `상대: ${team.members.map(m => `${content.species[m.species]?.name.ko} Lv${m.level}`).join(', ')}. 리그 전투(6:6)이고, 지면 포켓달러가 줄어듭니다.`,
      }
    }
    case 'league':
      return { title: '사천왕 → 챔피언 도전', description: '사천왕 4연전 후 챔피언과 싸웁니다. 체력은 연전 동안 이어지고, 지면 그 자리에서 끝납니다.' }
  }
}
