import { describe, expect, it } from 'vitest'
import { parseContentPack } from '../../src/content/load.ts'
import { readContentDir } from '../../scripts/lib/read-content.ts'
import { roleEffectLines, roleEffects, tacticHint } from '../../src/ui/battle-text.ts'

const content = parseContentPack(readContentDir('content'))

describe('battle wording from balance (Codex #7-4, playtest-5 B2)', () => {
  it('the preserve tactic states the real retreat threshold', () => {
    const pct = Math.round(content.balance.battle.preserveHpThreshold * 100)
    expect(tacticHint('preserve', content)).toContain(`HP ${pct}% 미만`)
    expect(tacticHint('aggressive', content)).toBe('주는 피해 +10%, 받는 피해 +5%')
  })
  it('role effects one per line (playtest-6 D6)', () => {
    expect(roleEffectLines(content).map(l => `${l.icon} ${l.text}`)).toEqual(['⚔️ 돌격 : 받는 피해 −15%', '🛡️ 유지 : 주는 피해 +5%, 받는 피해 −7%', '🏹 후방 : 주는 피해 +15%, 받는 피해 +15%'])
  })
  it('role effects line matches the role multipliers', () => {
    expect(roleEffects(content)).toBe('⚔️ 돌격 받는 −15% · 🛡️ 유지 주는 +5%·받는 −7% · 🏹 후방 주는 +15%·받는 +15%')
  })
})
