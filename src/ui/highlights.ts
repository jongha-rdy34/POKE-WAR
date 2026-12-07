/**
 * Big events worth a modal (docs/design/08-playtest-2.md E): legends, the champion and elite four,
 * badges, quests, uprisings and capitals. Own achievements, plus world events that touch everyone.
 */
import type { ContentPack } from '../content/load.ts'
import type { FactionId, GameEvent, GameResult, NodeId } from '../core/types.ts'

export interface Highlight {
  /** Index of the event in the log (the modal marks everything up to it as seen). */
  index: number
  title: string
  text: string
  species: string | null
  tone: 'good' | 'bad' | 'world'
  /** playtest-5 I5: months left before a lost capital decides a faction's fate. */
  countdown?: { left: number; total: number }
  /** playtest-5 I6: the end of the game, won or lost, and how. */
  ending?: { won: boolean; kind: string }
}

/** What the log alone does not say: who holds a node now, and the final result. */
export interface HighlightContext {
  ownerOf?: (node: NodeId) => FactionId | null
  result?: GameResult | null
}

export function highlights(log: readonly GameEvent[], from: number, player: FactionId, content: ContentPack, ctx: HighlightContext = {}): Highlight[] {
  const region = (id: string | null) => content.regions.find(r => r.id === id)?.name ?? '야생'
  const sp = (id: string) => content.species[id]?.name.ko ?? id
  const node = (id: string) => content.nodeIndex[id]?.node.name ?? id
  const out: Highlight[] = []
  for (let i = from; i < log.length; i++) {
    const e = log[i]!
    const mine = 'faction' in e && e.faction === player
    const h = (title: string, text: string, tone: Highlight['tone'], species: string | null = null, extra: Partial<Highlight> = {}) => out.push({ index: i, title, text, species, tone, ...extra })
    const total = content.balance.conquest.capitalRecoveryTurns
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
      case 'reward-granted':
        // Phase 15 T1: what a stage or the Creator's Trial gave.
        if (mine) h(e.title, `받은 보상: ${[...e.species.map(sp), ...(e.pokedollar ? [`${e.pokedollar}₽`] : [])].join(', ') || '없음'}`, 'good', e.species[0] ?? null)
        break
      case 'quest-completed':
        if (mine && !e.reward) h('퀘스트 완료', '보상은 전투 결과에 따라 골랐다.', 'good')
        else if (mine) h('퀘스트 완료', e.substitute ? `보상 ${sp(e.reward)}은(는) 이미 주인이 있어 이상한사탕으로 받았다.` : `보상으로 ${sp(e.reward)}을(를) 얻었다!`, 'good', e.substitute ? null : e.reward)
        break
      case 'uprising-started':
        h(e.kind === 'great' ? '대봉기 발생' : '봉기 발생', `${e.nodes.map(node).join(', ')}에서 봉기가 일어났다${e.legend ? ` — ${sp(e.legend)}이(가) 이끈다` : ''}. ${content.balance.uprising.truceMonths}개월 동안 맞닿은 지역끼리 휴전한다.`, 'world', e.legend)
        break
      case 'uprising-ended':
        h('봉기 진압', `${region(e.faction)}이(가) 마지막 봉기를 진압했다. 세계 긴장도 ${e.tension}.`, 'world')
        break
      case 'capital-lost':
        if (mine) h('수도 함락', `${node(e.nodeId)}을(를) 잃었다! ${e.deadline - e.turn}개월 안에 되찾지 못하면 패배한다.`, 'bad', null, { countdown: { left: e.deadline - e.turn, total } })
        // Codex #8-2: when the player took it later from someone else, that capture tells it instead.
        else if (ctx.ownerOf?.(e.nodeId) === player && !log.slice(i + 1).some(x => x.type === 'node-captured' && x.faction === player && x.nodeId === e.nodeId)) h('상대 수도 점령', `${region(e.faction)}의 수도 ${node(e.nodeId)}을(를) 점령했다! ${e.deadline - e.turn}개월 동안 지키면 ${region(e.faction)}은(는) 무너진다.`, 'good', null, { countdown: { left: e.deadline - e.turn, total } })
        break
      case 'node-captured': {
        // Codex #8-2: an enemy capital already lost to a third faction, now taken by the player — the
        // old deadline keeps running, so the countdown is shown again from this capture.
        if (!mine) break
        const owner = Object.entries(content.capitals).find(([, n]) => n === e.nodeId)?.[0]
        if (!owner || owner === player) break
        let lost: Extract<GameEvent, { type: 'capital-lost' }> | null = null
        for (let k = i - 1; k >= 0; k--) {
          const x = log[k]!
          if (x.type === 'capital-recovered' && x.faction === owner) break
          if (x.type === 'capital-lost' && x.faction === owner) { lost = x; break }
        }
        if (lost && lost.deadline > e.turn) h('상대 수도 점령', `${region(owner)}의 수도 ${node(e.nodeId)}을(를) 빼앗았다! ${lost.deadline - e.turn}개월 동안 지키면 ${region(owner)}은(는) 무너진다.`, 'good', null, { countdown: { left: lost.deadline - e.turn, total } })
        break
      }
      case 'game-ended': {
        const winner = e.winner ?? ctx.result?.winner ?? null
        const won = winner === player
        const kind = e.reason === 'conquest' ? (won ? '정복 승리' : `정복 패배 — ${region(winner)}이(가) 세 지역을 차지했다`)
          : e.reason === 'defeat' ? '수도 상실 패배'
          : won ? '기한 점수 승리' : `기한 점수 패배 — 1위 ${region(winner)}`
        h(won ? '승리!' : '패배', kind, won ? 'good' : 'bad', null, { ending: { won, kind } })
        break
      }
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
