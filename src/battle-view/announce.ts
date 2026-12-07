/**
 * Codex #9-5: what the canvas shows only as emoji, transparency and floor outlines, in words for
 * screen readers — stun, buffs and debuffs, taunt, vanish, and floor warnings of hits to come.
 * Pure: the view reads the lines due by the current tick into a polite live region.
 */
import type { ContentPack } from '../content/load.ts'
import { moveView } from '../content/moves.ts'
import type { BattleLog, Cell } from '../systems/battle/types.ts'

/** `priority`: 3 floor warnings and held attacks, 2 stun / taunt / vanish, 1 buffs, debuffs and ends. */
export interface Announcement { tick: number; text: string; priority: number }

const pct = (v: number) => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`

/** "가로 3–5, 세로 2–4" (1-based columns and rows), or one cell. */
export function cellsText(cells: readonly Cell[]): string {
  if (!cells.length) return ''
  const xs = cells.map(c => c.x + 1)
  const ys = cells.map(c => c.y + 1)
  const range = (v: number[]) => { const lo = Math.min(...v); const hi = Math.max(...v); return lo === hi ? `${lo}` : `${lo}–${hi}` }
  return `가로 ${range(xs)}, 세로 ${range(ys)}`
}

export function announcements(log: BattleLog, content: ContentPack): Announcement[] {
  const side = (u: number) => (log.units[u]!.side === 'attacker' ? '공격 측' : '방어 측')
  const name = (u: number) => `${side(u)} ${content.species[log.units[u]!.species]?.name.ko ?? log.units[u]!.species}`
  const secs = (ticks: number) => `${Math.max(1, Math.round(ticks / log.ticksPerSecond))}초`
  const move = (id: string) => moveView(id, content)?.name ?? id
  const out: Announcement[] = []
  let lastMove = new Map<number, string>()
  for (const e of log.events) {
    switch (e.type) {
      case 'use-move':
        lastMove = lastMove.set(e.unit, e.move)
        break
      case 'status': {
        const who = name(e.target)
        const len = secs(e.untilTick - e.tick)
        const stat = e.stat ?? ((e.kind === 'buff') === (e.value < 0) ? 'taken' : 'dealt')
        const text = e.kind === 'stun' ? `${who} 정지 ${len}`
          : e.kind === 'taunt' ? `${who} 도발됨: ${len} 동안 ${name(e.unit)}만 공격`
          : e.kind === 'vanish' ? `${who} 사라짐 ${len} (공격받지 않음)`
          : e.kind === 'invulnerable' ? `${who} 무적 ${len} (피해·상태 이상 없음)`
          : `${who} ${stat === 'dealt' ? '주는 피해' : '받는 피해'} ${pct(e.value)} ${len}`
        out.push({ tick: e.tick, text, priority: e.kind === 'buff' || e.kind === 'debuff' ? 1 : 2 })
        break
      }
      case 'status-end':
        if (e.kind === 'stun' || e.kind === 'taunt' || e.kind === 'vanish') out.push({ tick: e.tick, text: `${name(e.target)} ${e.kind === 'stun' ? '정지' : e.kind === 'taunt' ? '도발' : '사라짐'} 끝`, priority: 1 })
        break
      case 'delayed':
        out.push({ tick: e.tick, text: `경고: ${name(e.unit)}의 ${move(lastMove.get(e.unit) ?? '')}이(가) ${secs(e.hitTick - e.tick)} 뒤 ${cellsText(e.cells)}에 떨어짐`, priority: 3 })
        break
      case 'channel':
        out.push({ tick: e.tick, text: `${name(e.unit)}이(가) ${secs(e.toTick - e.fromTick)} 동안 ${cellsText(e.cells)}을(를) 계속 공격`, priority: 3 })
        break
      default:
    }
  }
  return out
}

/**
 * Codex #10 N2: what the live region says next. Up to `max` lines, most urgent first (in battle
 * order among equals); the rest wait for the next update instead of being dropped.
 */
export function nextLines(queue: readonly Announcement[], max = 3): { lines: string[]; rest: Announcement[] } {
  const picked = [...queue.keys()].sort((a, b) => queue[b]!.priority - queue[a]!.priority || a - b).slice(0, max).sort((a, b) => a - b)
  const chosen = new Set(picked)
  return { lines: picked.map(i => queue[i]!.text), rest: queue.filter((_, i) => !chosen.has(i)) }
}
