/**
 * roster: special-condition evolutions (SPEC 해결된 질문 9, "함께한 기간 방식").
 * Checked at month end, next to level evolutions:
 *  - friendship: months held ≥ max(min, base − perLevel × research-lab level) and level ≥ friendshipMinLevel
 *  - time of day: day/night by calendar month parity (balance.evolution.dayMonths)
 *  - known move, held item, party species: replaced by level ≥ conditionLevel
 * Links without structured conditions (nincada → shedinja "shed") are handled by gainExp, not here.
 */
import type { ContentPack } from '../../content/load.ts'
import type { Balance, Species } from '../../content/schema.ts'
import type { GameEvent, GameState, PokemonInstance } from '../../core/types.ts'
import { calendar } from '../../core/turn.ts'
import { buildingLevel } from '../economy/buildings.ts'
import { recordDex } from './pokemon.ts'
import { changeForm } from './evolution.ts'

type Link = Species['evolution']['to'][number]

export function requiredFriendshipMonths(researchLevel: number, balance: Balance): number {
  const e = balance.evolution
  return Math.max(e.friendshipMinMonths, Math.ceil(e.friendshipBaseMonths - researchLevel * e.friendshipMonthsPerResearchLevel))
}

function satisfied(link: Link, mon: PokemonInstance, monthsHeld: number, research: number, isDay: boolean, balance: Balance): boolean {
  const c = link.conditions
  if (link.trigger !== 'other' || !c) return false
  const e = balance.evolution
  if (c.friendship && (monthsHeld < requiredFriendshipMonths(research, balance) || mon.level < e.friendshipMinLevel)) return false
  if (c.timeOfDay && (c.timeOfDay === 'day') !== isDay) return false
  if ((c.knownMove || c.heldItem || c.partySpecies) && mon.level < e.conditionLevel) return false
  return true
}

export function specialEvolutions(state: GameState, content: ContentPack): GameState {
  const month = calendar(state, content.balance).month
  const isDay = (month % 2 === 1) === (content.balance.evolution.dayMonths === 'odd')
  const log: GameEvent[] = [...state.log]
  const factions = state.factions.map(f => {
    const research = buildingLevel(f, 'research-lab')
    const pokemon = f.pokemon.map(p => {
      const monthsHeld = state.turn - p.acquiredTurn + 1
      const link = content.species[p.species]!.evolution.to.find(l => satisfied(l, p, monthsHeld, research, isDay, content.balance))
      if (!link) return p
      log.push({ turn: state.turn, type: 'evolved', faction: f.id, pokemonId: p.id, from: p.species, to: link.species })
      return changeForm(p, link.species, p.level, content)
    })
    return recordDex({ ...f, pokemon }, pokemon.map(p => p.species))
  })
  return { ...state, factions, log }
}
