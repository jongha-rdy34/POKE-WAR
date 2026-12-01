import type { ContentPack } from '../content/load.ts'
import type { GameState } from '../core/types.ts'
import { adjacentNodes } from '../systems/league/army.ts'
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
    case 'boss': {
      const boss = content.bosses.find(b => b.id === purpose.bossId)!
      return {
        title: `특수 보스: ${boss.name}`,
        description: `퀘스트 상대입니다. 리그 전투(6:6)이고, 상대 레벨은 ${content.balance.quests.bossLevels.join('~')}입니다. 지면 다음 달에 다시 도전할 수 있습니다(패널티 없음).${boss.drops ? ' 이기면 퀘스트 아이템을 얻습니다.' : ''}`,
      }
    }
    case 'invasion': {
      const node = content.nodeIndex[purpose.target]?.node
      const owner = game.nodes.find(n => n.id === purpose.target)?.owner
      const region = content.regions.find(r => r.id === owner)?.name ?? '주인 없음'
      const squad = player.squads.find(s => s.id === purpose.squadId)
      const bySea = !!squad && !adjacentNodes(squad.nodeId, content).includes(purpose.target)
      return {
        title: `침공: ${node?.name ?? purpose.target} (${region})`,
        description: `이기면 거점을 점령하고 부대가 들어갑니다. 전쟁 전투(최대 10마리)이고, 이 부대의 포켓몬만 출전합니다.${bySea ? ' 해로 침공이라 지금 출항하고, 도착하는 달 말에 이 진형으로 싸웁니다.' : ''}`,
      }
    }
  }
}
