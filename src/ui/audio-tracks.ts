/**
 * playtest-7 C5: which battle music plays (pure; the mapping is reported to head for review).
 *  - a legendary or mythical pokemon on either side (legend fights, great uprisings) → 전설·대봉기
 *  - gym → 관장, elite four → 사천왕, champion → 챔피언, special boss → 특수 보스
 *  - other wars (invasions, rebels, replays) → the attacker's region theme (호연 theme for anything else)
 */
import type { ContentPack } from '../content/load.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import type { BattlePurpose } from './store.ts'

export type BgmId = 'hgss-kanto-trainer' | 'hgss-johto-trainer' | 'oras-trainer' | 'bw2-kanto-gym-leader' | 'spl-elite4' | 'bw-rival' | 'dpp-rival' | 'xd-miror-b'

const WAR: Record<string, BgmId> = { kanto: 'hgss-kanto-trainer', johto: 'hgss-johto-trainer', hoenn: 'oras-trainer' }

export function bgmFor(purpose: BattlePurpose, logs: readonly BattleLog[], content: ContentPack, attacker: string | null = null): BgmId {
  const legend = logs.some(l => l.units.some(u => content.species[u.species]?.isLegendary || content.species[u.species]?.isMythical))
  if (purpose.kind === 'boss') return 'xd-miror-b'
  if (purpose.kind === 'gym') return 'bw2-kanto-gym-leader'
  if (purpose.kind === 'league') return purpose.opponent === 'champion' ? 'bw-rival' : 'spl-elite4'
  if (legend) return 'dpp-rival'
  return WAR[attacker ?? ''] ?? 'oras-trainer'
}
