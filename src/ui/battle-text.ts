/** Battle wording built from balance numbers, so the screen never disagrees with the engine (Codex #7-4, playtest-5 B2). */
import type { ContentPack } from '../content/load.ts'
import type { BattleRole, BattleTactic } from '../core/types.ts'

type Mult = { dealt: number; taken: number }

const pct = (x: number) => {
  const d = Math.round((x - 1) * 100)
  return d > 0 ? `+${d}%` : `−${-d}%`
}

/** "주는 피해 +10% · 받는 피해 −5%"; parts at 100% are left out. */
export function multText(m: Mult, short = false): string {
  const parts: string[] = []
  if (Math.round(m.dealt * 100) !== 100) parts.push(`${short ? '주는' : '주는 피해'} ${pct(m.dealt)}`)
  if (Math.round(m.taken * 100) !== 100) parts.push(`${short ? '받는' : '받는 피해'} ${pct(m.taken)}`)
  return parts.join(short ? '·' : ', ')
}

export function tacticHint(t: BattleTactic, content: ContentPack): string {
  const b = content.balance.battle
  if (t === 'type-advantage') return '상성이 좋은 적을 먼저 노림'
  if (t === 'preserve') return `HP ${Math.round(b.preserveHpThreshold * 100)}% 미만이면 뒤로 물러나며, 사거리 안의 적은 계속 공격`
  return multText(b.tactics[t])
}

export const ROLE_ICON: Record<BattleRole, string> = { assault: '⚔️', hold: '🛡️', rear: '🏹' }
export const ROLE_NAME: Record<BattleRole, string> = { assault: '돌격', hold: '유지', rear: '후방' }

/** playtest-6 D6: one line per role, "돌격 : 받는 피해 −15%" (the icon apart, for screen readers to skip). */
export function roleEffectLines(content: ContentPack): { role: BattleRole; icon: string; text: string }[] {
  const roles = content.balance.battle.roles as Record<BattleRole, Mult>
  return (['assault', 'hold', 'rear'] as const).map(r => ({ role: r, icon: ROLE_ICON[r], text: `${ROLE_NAME[r]} : ${multText(roles[r]) || '변화 없음'}` }))
}

/** "⚔️ 돌격 받는 −15% · 🛡️ 유지 주는 +5%·받는 −7% · 🏹 후방 주는 +15%·받는 +15%" */
export function roleEffects(content: ContentPack): string {
  const roles = content.balance.battle.roles as Record<BattleRole, Mult>
  return (['assault', 'hold', 'rear'] as const).map(r => `${ROLE_ICON[r]} ${ROLE_NAME[r]} ${multText(roles[r], true) || '변화 없음'}`).join(' · ')
}
