/** Starting pokemon: every fixed starter plus one choice (player-picked, AI-drawn from the seeded RNG). */
import type { ContentPack } from '../../content/load.ts'
import { GameSetupError, type NewGameOptions } from '../../core/create-game.ts'
import { pick } from '../../core/rng.ts'
import type { GameState } from '../../core/types.ts'
import { addPokemon } from './pokemon.ts'

export function grantStarters(state: GameState, opts: NewGameOptions, content: ContentPack): GameState {
  let s = state
  for (const faction of state.factions) {
    const trainer = content.trainers.find(t => t.id === faction.trainerId)!
    let chosen: string[] = []
    if (trainer.starters.choice.length > 0) {
      if (faction.controller === 'player') {
        if (!opts.starterChoice || !trainer.starters.choice.includes(opts.starterChoice)) {
          throw new GameSetupError(`Pick a starter from: ${trainer.starters.choice.join(', ')}`)
        }
        chosen = [opts.starterChoice]
      } else {
        const r = pick(s.rng, trainer.starters.choice)
        s = { ...s, rng: r.rng }
        chosen = [r.value]
      }
    }
    for (const species of [...trainer.starters.fixed, ...chosen]) {
      s = addPokemon(s, faction.id, species, content.balance.roster.starterLevel, content).state
    }
    if (chosen[0]) s = { ...s, factions: s.factions.map(f => (f.id === faction.id ? { ...f, starterSpecies: chosen[0]! } : f)) }
  }
  return s
}
