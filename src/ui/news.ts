/**
 * 소식지 (C4): the event log as Korean news. No new save data: the player sees everything about
 * its own faction and the public events (league, invasions, capitals) of the others.
 */
import type { ContentPack } from '../content/load.ts'
import type { GameEvent, GameState } from '../core/types.ts'

export interface NewsItem {
  turn: number
  faction: string | null
  text: string
  mine: boolean
}

/** Events everyone hears about. */
const PUBLIC = new Set<GameEvent['type']>([
  'gym-cleared', 'elite-four-cleared', 'became-champion', 'invasion', 'node-captured', 'capital-lost', 'capital-recovered', 'faction-defeated', 'region-absorbed', 'game-ended', 'squad-sailed',
  'rebellion-started', 'rebellion-suppressed', 'uprising-started', 'uprising-ended', 'legend-claimed', 'quest-completed', 'hideouts-appeared', 'boss-defeated',
])

export function newsText(e: GameEvent, content: ContentPack): string | null {
  const region = (id: string | null | undefined) => (id ? content.regions.find(r => r.id === id)?.name ?? id : '주인 없음')
  const node = (id: string) => content.nodeIndex[id]?.node.name ?? id
  const sp = (id: string) => content.species[id]?.name.ko ?? id
  const group = (id: string) => content.rebels.find(g => g.id === id)?.name ?? (id === 'wild' ? '야생 포켓몬' : id)
  switch (e.type) {
    case 'gym-cleared': return `${region(e.faction)}: ${e.leader}에게 이겨 배지 ${e.badges}개${e.auto ? ' (도전 없이 클리어)' : ''}`
    case 'elite-four-cleared': return `${region(e.faction)}: 사천왕 통과 — 이제 다른 지역을 침공할 수 있다`
    case 'became-champion': return `${region(e.faction)}: ${e.defeated}을(를) 꺾고 챔피언이 되었다`
    case 'invasion': return `${region(e.faction)}의 부대가 ${node(e.nodeId)}(${region(e.defender)})를 침공해 ${e.won ? '승리' : '패배'}${e.garrison ? ' (수비대와 교전)' : ''}${e.won && !e.champion ? ' · 비챔피언 침공' : ''}`
    case 'node-captured': return `${node(e.nodeId)}: ${region(e.from)} → ${region(e.faction)} 점령`
    case 'capital-lost': return `${region(e.faction)}: 수도 ${node(e.nodeId)} 함락! ${e.deadline + 1}턴 말까지 되찾지 못하면 패배`
    case 'capital-recovered': return `${region(e.faction)}: 수도 ${node(e.nodeId)} 탈환`
    case 'faction-defeated': return `${region(e.faction)} 진영 패배`
    case 'region-absorbed': return `${region(e.faction)} 진영이 ${region(e.from)} 진영의 거점 ${e.nodes.length}곳을 흡수`
    case 'rebellion-started': return `${region(e.faction)}: ${group(e.group)}이(가) ${node(e.nodeId)}${e.defected ? '에서 이탈해 반란군에 넘어갔다' : '를 점거했다 (반란)'}`
    case 'rebellion-suppressed': return `${region(e.faction)}이(가) ${node(e.nodeId)}의 ${group(e.group)}을(를) 진압했다`
    case 'uprising-started': return e.kind === 'great'
      ? `대봉기! 전설 ${sp(e.legend ?? '')}이(가) 야생 대군을 이끌고 ${e.nodes.map(node).join(', ')}에 나타났다 (긴장도 ${Math.round(e.tension)}) — 봉기 중 휴전`
      : `소봉기! 야생 포켓몬이 ${e.nodes.map(node).join(', ')}를 점거했다 (긴장도 ${Math.round(e.tension)}) — 봉기 중 휴전`
    case 'uprising-ended': return `${region(e.faction)}이(가) 마지막 봉기를 진압했다. 긴장도 ${Math.round(e.tension)}`
    case 'legend-claimed': return `${region(e.faction)}이(가) 전설 ${sp(e.species)}을(를) 얻었다`
    case 'hideouts-appeared': return `${group(e.group)} 아지트가 ${e.nodes.map(node).join(', ')}에 나타났다 (${region(e.faction)})`
    case 'reward-granted': return `${region(e.faction)}이(가) ${e.title} 보상을 받았다`
    case 'boss-appeared': return `특수 보스 ${content.bosses.find(b => b.id === e.boss)?.name ?? e.boss}이(가) ${node(e.nodeId)}에 나타났다`
    case 'boss-defeated': return `${region(e.faction)}이(가) 특수 보스 ${content.bosses.find(b => b.id === e.boss)?.name ?? e.boss}를 이겼다${e.item ? ' · 퀘스트 아이템 획득' : ''}`
    case 'quest-step': return null
    case 'quest-completed': return `${region(e.faction)} 퀘스트 완료!${!e.reward ? '' : e.substitute ? ` (${sp(e.reward)}은 이미 주인이 있어 이상한사탕으로 대체)` : ` 보상 ${sp(e.reward)}`}`
    case 'stability-changed': return e.to < e.from && Math.floor(e.from / 10) !== Math.floor(e.to / 10) && e.to < 50 ? `${region(e.region)} 안정도 ${Math.round(e.to)}로 하락` : null
    case 'squad-sailed': return `${region(e.faction)}의 부대가 ${node(e.from)}에서 ${node(e.to)}(으)로 출항 (${e.arriveTurn + 1}턴 말 도착)`
    case 'squad-formed': return `부대 편성 (${node(e.nodeId)})`
    case 'squad-moved': return `부대 이동: ${node(e.from)} → ${node(e.to)}`
    case 'squad-disbanded': return e.defeated ? '부대가 패배해 흩어졌다' : '부대 해산'
    case 'capture-succeeded': return `${sp(e.species)} Lv${e.level} 포획`
    case 'evolved': return `${sp(e.from)} → ${sp(e.to)} 진화`
    case 'league-challenge-failed': return `도전 실패 · 포켓달러 −${e.penalty}`
    case 'building-upgraded': return `${content.buildings.find(b => b.id === e.building)?.name ?? e.building} Lv${e.level}`
    case 'game-ended': return e.reason === 'conquest' ? `${region(e.winner)}의 정복 승리` : e.reason === 'defeat' ? '패배 — 수도를 되찾지 못했다' : '기한 종료'
    default: return null
  }
}

/** News of the last `months` months, newest first. */
export function newsItems(game: GameState, content: ContentPack, months = 3): NewsItem[] {
  const me = game.factions.find(f => f.controller === 'player')?.id ?? null
  const since = game.turn - months + 1
  const out: NewsItem[] = []
  for (const e of game.log) {
    if (e.turn < since) continue
    const faction = 'faction' in e ? e.faction : null
    const mine = faction === me || (e.type === 'invasion' && e.defender === me) || (e.type === 'node-captured' && e.from === me)
    if (!mine && !PUBLIC.has(e.type)) continue
    const text = newsText(e, content)
    if (text) out.push({ turn: e.turn, faction, text, mine })
  }
  return out.reverse()
}
