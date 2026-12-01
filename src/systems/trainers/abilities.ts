/**
 * trainers R-1: trainer abilities driven by data. Each trainer's numbers live in
 * balance.trainers[<trainerId>] and are read by key, so changing a trainer document only
 * changes data. Keys and their meaning:
 *  - gymRewardPokeballs        extra pokeballs per gym won (Red)
 *  - eliteFourRewardRareCandy  rare candies per elite four member beaten (Red)
 *  - championLegendCapture     1 = champion → one unclaimed legend of legends.championCapture (Red, T5)
 *  - monthlyPokedollarBonus    monthly pokedollar income × (1 + x) (Giovanni)
 *  - pokeballBundleIntervalMonths / pokeballBundleSize  balls every N months (Giovanni)
 *  - movePowerBonus            damage dealt × (1 + x) in every battle (Ethan)
 *  - battleWinExpBonus         battle exp × (1 + x) when the side wins (Silver)
 *  - peacefulStabilityPenalty  peaceful-month stability × (1 − x) (Silver, unrest)
 *  - occupiedStabilityDecay / portOccupiedDecay  occupied decay overrides (Maxie / Archie, unrest)
 *  - waterPowerBonus           water-type move power + x (Archie)
 *  - legendTensionGain         world tension + x when the quest legend is obtained (Maxie, Archie)
 *  - questResearchLevel        research lab level a quest step needs (default 3, T4)
 *  - gymFailPenaltyWaived / autoClearNormalGym  no penalty for gym losses / normal gyms clear without a battle (Brendan)
 */
import type { ContentPack } from '../../content/load.ts'
import type { Faction } from '../../core/types.ts'
import type { BattleSide } from '../battle/types.ts'

export function abilityValue(f: Faction, key: string, content: ContentPack, fallback = 0): number {
  return content.balance.trainers[f.trainerId]?.[key] ?? fallback
}

/** Battle-side modifiers from the faction's trainer (Ethan power, Archie water). */
export function factionModifiers(f: Faction, content: ContentPack, damageTaken = 1): BattleSide['modifiers'] {
  const water = abilityValue(f, 'waterPowerBonus', content)
  return {
    damageDealt: 1 + abilityValue(f, 'movePowerBonus', content),
    damageTaken,
    ...(water ? { typePower: { water } } : {}),
  }
}
