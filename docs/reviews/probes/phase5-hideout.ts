import assert from 'node:assert/strict'
import { serialize } from '../../../src/core/serialize.ts'
import { loadGame } from '../../../src/systems/save.ts'
import { advanceMonth } from '../../../src/systems/index.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'
import { invadeWithLog } from '../../../src/systems/conquest/invade.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'
import { makePokemon, recordDex } from '../../../src/systems/roster/pokemon.ts'
import { advanceQuest } from '../../../src/systems/trainers/quests.ts'
import { commandBlocker, issueCommand, newGame } from '../../../src/systems/index.ts'

const content = parseContentPack(readContentDir('content'))
const target = 'celadon-city'
const source = adjacentNodes(target, content).find(node => node !== 'saffron-city')!
const initial = newGame({ seed: 21, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, content)
const faction = (state: typeof initial) => state.factions.find(f => f.id === 'kanto')!
const pokemon = Array.from({ length: 10 }, (_, i) => makePokemon(`probe-${i}`, 'tyranitar', 100, content))
const roster = { ...initial, factions: initial.factions.map(f => f.id === 'kanto' ? recordDex({ ...f, pokemon }, ['tyranitar']) : f) }
const formed = issueCommand(roster, { type: 'form-squad', faction: 'kanto', pokemonIds: pokemon.map(p => p.id) }, content)
const squadId = faction(formed).squads[0]!.id
const ready = {
  ...formed,
  turn: 5,
  factions: formed.factions.map(f => f.id === 'kanto' ? { ...f, squads: f.squads.map(s => ({ ...s, nodeId: source })) } : f),
}
const active = advanceQuest(ready, 'kanto', content)
const units = recommendFormation(pokemon.map(p => ({ pokemonId: p.id, species: p.species })), 'attacker', 'war', content)
const command = { type: 'invade' as const, faction: 'kanto', target, squadId, tactic: 'aggressive' as const, units }
assert.equal(commandBlocker(active, command, content), null)
const result = invadeWithLog(active, command, content)
assert.equal(result.log?.result.winner, 'attacker')
assert.equal(result.state.nodes.find(n => n.id === target)?.owner, 'kanto')
console.log('Hideout cleared:', !result.state.rebellions.some(r => r.nodeId === target))
console.log('Winning squad retained:', faction(result.state).squads.some(s => s.id === squadId))

const capturedSites = {
  ...ready,
  nodes: ready.nodes.map(n => n.id === target || n.id === 'saffron-city' ? { ...n, owner: 'johto' } : n),
}
const missed = advanceQuest(capturedSites, 'kanto', content)
const skipped = advanceQuest({ ...missed, turn: 6 }, 'kanto', content)
console.log('Hideout step advanced without either victory:', faction(skipped).quest?.step === 1)

const step = (state: typeof initial, n: number) => {
  for (let i = 0; i < n; i++) state = advanceMonth(state, content)
  return state
}
const midpoint = step(initial, 18)
const continuous = step(midpoint, 18)
const reloaded = step(loadGame(serialize(midpoint), content), 18)
assert.deepEqual(reloaded, continuous)
console.log('Headless 18 + save/load + 18 matches uninterrupted:', true)
