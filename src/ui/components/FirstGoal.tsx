/**
 * playtest-6 D4 (to be checked in play): after the first-run walkthrough, one thing to do right
 * now — catch a pokemon from this month's encounters — and, once done, what it changed.
 * A small status card on the map, not a dialog: the game stays playable.
 */
import type { Faction, GameEvent } from '../../core/types.ts'

/** Counts when the goal was set, and where the log stood then. */
export interface GoalStart { pokemon: number; dex: number; balls: number; logIndex: number }

export const goalStart = (f: Faction, log: readonly GameEvent[] = []): GoalStart => ({ pokemon: f.pokemon.length, dex: f.dex.length, balls: f.resources.pokeballs ?? 0, logIndex: log.length })

/** Codex #9-6: met by a capture of this faction after the goal was set (a gift or reward does not count). */
export function goalDone(start: GoalStart, log: readonly GameEvent[], faction: string): boolean {
  for (let i = start.logIndex; i < log.length; i++) {
    const e = log[i]!
    if (e.type === 'capture-succeeded' && e.faction === faction) return true
  }
  return false
}

export function FirstGoal({ start, faction, log, onClose }: { start: GoalStart; faction: Faction; log: readonly GameEvent[]; onClose: () => void }) {
  const now = goalStart(faction, log)
  const done = goalDone(start, log, faction.id)
  return (
    <aside className={`first-goal${done ? ' done' : ''}`} role="status" aria-label="첫 목표">
      {done ? (
        <p>
          <strong>🎉 잡았다!</strong> 포켓몬 {start.pokemon}→{now.pokemon}마리 · 도감 {start.dex}→{now.dex}종 · 몬스터볼 {start.balls}→{now.balls}개.
          {' '}새 포켓몬은 ‘포켓몬·부대’에서 부대에 넣을 수 있습니다.
        </p>
      ) : (
        <p><strong>🎯 첫 목표</strong> 아래 ‘조우’ 탭에서 이번 달 나온 포켓몬을 한 마리 잡아 보세요.</p>
      )}
      <button type="button" className="small" onClick={onClose}>{done ? '좋아요' : '나중에'}</button>
    </aside>
  )
}
