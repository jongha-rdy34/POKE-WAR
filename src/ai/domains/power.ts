/**
 * AI-5 power: captures, roster turnover at the cap, rare candy, evolutions.
 *  - Captures: try an encounter when it adds value (potential base stats × level) and a ball is
 *    spare; at the roster cap, release the weakest benched pokemon only for a clearly better
 *    guaranteed catch (a failed roll would lose both). Others are left to expire.
 *  - Rare candy: raise the lowest of the top six (the core team) — batched, one action.
 *  - Evolution: stone / trade evolutions that raise base stats, biggest gain first (one action).
 *  - Training (playtest-2 T): the training slots hold the strongest pokemon outside the squads.
 *  - While reinforcing (a class cooling down after a losing streak, A7b, or no battle for
 *    stallMonths) every power action is more urgent.
 */
import { stoneAlternativePrice } from '../../systems/economy/buildings.ts'
import type { ContentPack } from '../../content/load.ts'
import type { Faction, GameState } from '../../core/types.ts'
import { rosterCap, rosterCount } from '../../systems/roster/pokemon.ts'
import { trainingSlots } from '../../systems/roster/training.ts'
import { reinforcing } from '../memory.ts'
import type { Candidate, Generator } from '../plan.ts'
import { bst, byId, factionOf, monValue, tryCommand } from '../util.ts'

/** Pokemon not in any squad, weakest first (release candidates). */
function benchWeakest(f: Faction, content: ContentPack) {
  const inSquad = new Set(f.squads.flatMap(q => q.pokemonIds))
  return f.pokemon.filter(p => !inSquad.has(p.id) && !(content.species[p.species]!.isLegendary || content.species[p.species]!.isMythical))
    .sort((a, b) => monValue(a.species, a.level, content) - monValue(b.species, b.level, content) || byId(a.id, b.id))
}

function captures(s: GameState, faction: string, content: ContentPack): GameState | null {
  let st = s
  let acted = false
  for (const enc of s.encounters.filter(e => e.faction === faction).sort((a, b) => byId(a.id, b.id))) {
    const f = factionOf(st, faction)
    const value = monValue(enc.species, enc.level, content)
    const full = rosterCount(f, content) >= rosterCap(f, content.balance)
    const weakest = benchWeakest(f, content)[0]
    let next: GameState | null = null
    if ((f.resources.pokeballs ?? 0) >= 1) {
      if (!full) next = tryCommand(st, { type: 'attempt-capture', faction, encounterId: enc.id }, content)
      else if (enc.guaranteed && weakest && value > monValue(weakest.species, weakest.level, content) * 1.25) {
        const released = tryCommand(st, { type: 'release-pokemon', faction, pokemonId: weakest.id }, content)
        next = released && tryCommand(released, { type: 'attempt-capture', faction, encounterId: enc.id }, content)
      }
    }
    // Unwanted encounters are left to expire at the next draw (no skip command needed).
    if (next) {
      st = next
      acted = true
    }
  }
  return acted ? st : null
}

export const power: Generator = (s, ctx) => {
  const f = factionOf(s, ctx.faction)
  const content = ctx.content
  const boost = reinforcing(s, f.id, content) ? 0.3 : 0
  const out: Candidate[] = []
  if (s.encounters.some(e => e.faction === f.id)) {
    out.push({ domain: 'power', key: 'capture', utility: 0.55 + boost + (f.pokemon.length < 12 ? 0.2 : 0), run: st => captures(st, f.id, content) })
  }
  const candy = f.resources[content.balance.roster.rareCandyResource] ?? 0
  if (candy > 0 && f.pokemon.length) {
    out.push({
      domain: 'power', key: 'rare-candy', utility: 0.4 + boost,
      run: st => {
        let x = st
        for (let i = 0; i < candy; i++) {
          const core = [...factionOf(x, f.id).pokemon].sort((a, b) => b.level - a.level || byId(a.id, b.id)).slice(0, 6).filter(p => p.level < 100)
          const low = core.sort((a, b) => a.level - b.level || byId(a.id, b.id))[0]
          const next = low && tryCommand(x, { type: 'use-rare-candy', faction: f.id, pokemonId: low.id }, content)
          if (!next) break
          x = next
        }
        return x === st ? null : x
      },
    })
  }
  // Training slots (playtest-2 T): the strongest benched pokemon train (squads keep the fighters).
  const slots = trainingSlots(f, content)
  if (slots > 0) {
    const inSquad = new Set(f.squads.flatMap(q => q.pokemonIds))
    const picks = f.pokemon.filter(p => !inSquad.has(p.id) && p.level < 100 && (f.training.includes(p.id) || p.lastBattleTurn !== s.turn))
      .sort((a, b) => monValue(b.species, b.level, content) - monValue(a.species, a.level, content) || byId(a.id, b.id))
      .slice(0, slots).map(p => p.id).sort(byId)
    if (picks.join() !== [...f.training].sort(byId).join()) {
      out.push({ domain: 'power', key: 'training', utility: 0.35 + boost, run: st => tryCommand(st, { type: 'set-training', faction: f.id, pokemonIds: picks }, content) })
    }
  }
  // Evolutions: one roster decision a month, best base-stat gains first (stones before money).
  const evolutions = [...f.pokemon].sort((a, b) => b.level - a.level || byId(a.id, b.id)).flatMap(p => content.species[p.species]!.evolution.to
    .filter(l => (l.trigger === 'stone' || l.trigger === 'trade') && content.species[l.species] && bst(l.species, content) > bst(p.species, content))
    .map(l => ({ pokemonId: p.id, into: l.species, gain: bst(l.species, content) - bst(p.species, content), money: l.trigger === 'trade' ? content.balance.evolution.tradePokedollar : stoneAlternativePrice(f, content) })))
    .sort((a, b) => b.gain - a.gain || byId(a.pokemonId, b.pokemonId))
  if (evolutions.length) {
    const stones = f.resources[content.balance.evolution.stoneResource] ?? 0
    out.push({
      domain: 'power', key: 'evolve', utility: Math.min(0.8, 0.3 + evolutions[0]!.gain / 300) + boost,
      cost: stones >= content.balance.evolution.stoneCost ? 0 : evolutions[0]!.money,
      run: st => {
        let x = st
        for (const e of evolutions) x = tryCommand(x, { type: 'evolve', faction: f.id, pokemonId: e.pokemonId, into: e.into }, content) ?? x
        return x === st ? null : x
      },
    })
  }
  return out
}
