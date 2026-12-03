/**
 * Big events worth a modal (docs/design/08-playtest-2.md E): legends, the champion and elite four,
 * badges, quests, uprisings and capitals. Own achievements, plus world events that touch everyone.
 */
import type { ContentPack } from '../content/load.ts'
import type { FactionId, GameEvent } from '../core/types.ts'

export interface Highlight {
  /** Index of the event in the log (the modal marks everything up to it as seen). */
  index: number
  title: string
  text: string
  species: string | null
  tone: 'good' | 'bad' | 'world'
}

export function highlights(log: readonly GameEvent[], from: number, player: FactionId, content: ContentPack): Highlight[] {
  const region = (id: string | null) => content.regions.find(r => r.id === id)?.name ?? '야생'
  const sp = (id: string) => content.species[id]?.name.ko ?? id
  const node = (id: string) => content.nodeIndex[id]?.node.name ?? id
  const out: Highlight[] = []
  for (let i = from; i < log.length; i++) {
    const e = log[i]!
    const mine = 'faction' in e && e.faction === player
    const h = (title: string, text: string, tone: Highlight['tone'], species: string | null = null) => out.push({ index: i, title, text, species, tone })
    switch (e.type) {
      case 'legend-claimed':
        if (mine) h('전설의 포켓몬', `${sp(e.species)}이(가) 동료가 되었다!`, 'good', e.species)
        break
      case 'became-champion':
        if (mine) h('챔피언 달성', `${e.defeated}을(를) 꺾고 챔피언이 되었다!`, 'good')
        break
      case 'elite-four-member-defeated':
        if (mine) h('사천왕 격파', `사천왕 ${e.name}을(를) 이겼다!`, 'good')
        break
      case 'elite-four-cleared':
        if (mine) h('사천왕 전원 격파', '이제 챔피언에 도전하고 다른 지역을 침공할 수 있다.', 'good')
        break
      case 'gym-cleared':
        if (mine) h('배지 획득', `관장 ${e.leader}에게서 배지를 얻었다 (배지 ${e.badges}개)${e.auto ? ' — 자동 클리어' : ''}`, 'good')
        break
      case 'quest-completed':
        if (mine) h('퀘스트 완료', e.substitute ? `보상 ${sp(e.reward)}은(는) 이미 주인이 있어 이상한사탕으로 받았다.` : `보상으로 ${sp(e.reward)}을(를) 얻었다!`, 'good', e.substitute ? null : e.reward)
        break
      case 'uprising-started':
        h(e.kind === 'great' ? '대봉기 발생' : '봉기 발생', `${e.nodes.map(node).join(', ')}에서 봉기가 일어났다${e.legend ? ` — ${sp(e.legend)}이(가) 이끈다` : ''}. 당분간 맞닿은 지역끼리 휴전한다.`, 'world', e.legend)
        break
      case 'uprising-ended':
        h('봉기 진압', `${region(e.faction)}이(가) 마지막 봉기를 진압했다. 세계 긴장도 ${e.tension}.`, 'world')
        break
      case 'capital-lost':
        if (mine) h('수도 함락', `${node(e.nodeId)}을(를) 잃었다! ${e.deadline - e.turn}턴 안에 되찾지 못하면 패배한다.`, 'bad')
        break
      case 'capital-recovered':
        if (mine) h('수도 탈환', `${node(e.nodeId)}을(를) 되찾았다.`, 'good')
        break
      case 'region-absorbed':
        h('지역 흡수', `${region(e.faction)}이(가) ${region(e.from)}의 거점 ${e.nodes.length}곳을 흡수했다.`, mine ? 'good' : 'world')
        break
    }
  }
  return out
}
