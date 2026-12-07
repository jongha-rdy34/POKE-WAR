/**
 * playtest-7 C6: the story of a finished game, built from the save log alone.
 *  - timeline: capitals lost and won back, capital battles and the player's own wars, champions,
 *    legends, great uprisings, fallen factions and the end
 *  - levels: top-6 average level per faction at each month end (`turn-ended.top6`; older saves lack it)
 *  - battles with a `replay` can be fought again exactly (simulateBattle is deterministic)
 */
import type { ContentPack } from '../content/load.ts'
import type { BattleReplay, FactionId, GameEvent } from '../core/types.ts'

export interface StoryEntry {
  /** Index of the event in the log (stable key). */
  index: number
  turn: number
  text: string
  tone: 'good' | 'bad' | 'world'
  replay?: BattleReplay
  /** The node fought over (the replay's music follows its region). */
  nodeId?: string
}

export interface Story {
  timeline: StoryEntry[]
  /** Month (turn) → top-6 average per faction. */
  levels: { turn: number; top6: Record<FactionId, number> }[]
}

export function buildStory(log: readonly GameEvent[], player: FactionId, content: ContentPack): Story {
  const region = (id: string | null) => (id ? content.regions.find(r => r.id === id)?.name ?? id : '야생')
  const sp = (id: string) => content.species[id]?.name.ko ?? id
  const node = (id: string) => content.nodeIndex[id]?.node.name ?? id
  const capitals = new Set(Object.values(content.capitals))
  const timeline: StoryEntry[] = []
  const levels: Story['levels'] = []
  log.forEach((e, index) => {
    const add = (text: string, tone: StoryEntry['tone'], replay?: BattleReplay) => timeline.push({ index, turn: e.turn, text, tone, ...(replay ? { replay } : {}), ...('nodeId' in e && replay ? { nodeId: e.nodeId } : {}) })
    const mine = 'faction' in e && e.faction === player
    switch (e.type) {
      case 'turn-ended':
        if (e.top6) levels.push({ turn: e.turn, top6: e.top6 })
        break
      case 'invasion': {
        const capital = capitals.has(e.nodeId)
        if (!capital && !e.replay) break
        const against = e.defender === player || mine
        const outcome = e.won ? '점령' : '실패'
        add(`${region(e.faction)} → ${region(e.defender)} ${node(e.nodeId)}${capital ? '(수도)' : ''} 침공 ${outcome}`,
          against ? ((mine ? e.won : !e.won) ? 'good' : 'bad') : 'world', e.replay)
        break
      }
      case 'capital-lost':
        add(`${region(e.faction)}이(가) 수도 ${node(e.nodeId)}을(를) 잃음 — ${e.deadline - e.turn}개월 안에 되찾아야 함`, mine ? 'bad' : 'world')
        break
      case 'capital-recovered':
        add(`${region(e.faction)}이(가) 수도 ${node(e.nodeId)}을(를) 되찾음`, mine ? 'good' : 'world')
        break
      case 'became-champion':
        add(`${region(e.faction)} 챔피언 달성 (${e.defeated} 격파)`, mine ? 'good' : 'world')
        break
      case 'legend-claimed':
        add(`${region(e.faction)}이(가) 전설 ${sp(e.species)} 획득`, mine ? 'good' : 'world')
        break
      case 'uprising-started':
        if (e.kind === 'great') add(`대봉기 — ${e.nodes.map(node).join(', ')}${e.legend ? ` (${sp(e.legend)})` : ''}`, 'world')
        break
      case 'faction-defeated':
        add(`${region(e.faction)} 멸망`, mine ? 'bad' : 'world')
        break
      case 'region-absorbed':
        add(`${region(e.faction)}이(가) ${region(e.from)}의 거점 ${e.nodes.length}곳을 흡수`, e.faction === player ? 'good' : e.from === player ? 'bad' : 'world')
        break
      case 'game-ended':
        add(e.reason === 'conquest' ? `정복 승리 — ${region(e.winner ?? null)}` : e.reason === 'defeat' ? '게임 종료 — 수도를 되찾지 못함' : '게임 종료 — 기한', e.winner === player ? 'good' : 'bad')
        break
      default:
    }
  })
  return { timeline, levels }
}
