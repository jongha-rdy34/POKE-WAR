import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { commandBlocker, newGame } from '../../../src/systems/index.ts'
import { recommendFormation } from '../../../src/systems/battle/deploy.ts'
import { SAVE_LIMITS, saveTextProblem } from '../../../src/persistence/saves.ts'
import { advanceQuests } from '../../../src/systems/trainers/quests.ts'
import { captureNode } from '../../../src/systems/conquest/invade.ts'
import { seaNeighbours } from '../../../src/systems/conquest/squads.ts'
import { checkVictory } from '../../../src/systems/conquest/victory.ts'
import { adjacentNodes } from '../../../src/systems/league/army.ts'
import { raiseRebellion } from '../../../src/systems/unrest/rebels.ts'
import { centralNodes, checkUprisings } from '../../../src/systems/unrest/uprising.ts'

const content = parseContentPack(readContentDir('content'))
const game = newGame({ seed: 31, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, content)

const css = readFileSync('src/ui/app.css', 'utf8')
const overlay = /\.overlay-card \{ background: rgb\((\d+) (\d+) (\d+) \/ (\d+)%\); \}/g
const darkOverlay = [...css.matchAll(overlay)].at(-1)
const warning = css.match(/\.overlay-card \.stab\.low, [^\n]+\{ color: #([a-f\d]{6}); \}/)
assert(darkOverlay && warning, 'expected dark-mode overlay and warning styles')
const luminance = (rgb: number[]) => rgb
  .map(n => n / 255)
  .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
  .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i]!, 0)
const alpha = Number(darkOverlay[4]) / 100
const lightestBackground = darkOverlay.slice(1, 4).map(n => Number(n) * alpha + 255 * (1 - alpha))
const warningRgb = warning[1]!.match(/../g)!.map(n => Number.parseInt(n, 16))
const contrast = (luminance(warningRgb) + 0.05) / (luminance(lightestBackground) + 0.05)
assert(contrast >= 4.5, 'minimum warning contrast across overlay backgrounds')
console.log('8R dark warning minimum contrast:', contrast.toFixed(2) + ':1')

const fallen = game.factions.find(f => f.id === 'johto')!
const capital = content.capitals[fallen.id]!
const rebelNode = game.nodes.find(n => n.owner === fallen.id && n.id !== capital && !fallen.squads.some(q => q.nodeId === n.id))!
const player = game.factions.find(f => f.id === 'kanto')!
const withRebels = raiseRebellion(game, fallen, rebelNode.regionId, rebelNode.id, false, content)
assert(withRebels.rebellions.some(r => r.nodeId === rebelNode.id), 'fixture must have a rebel force')
const captured = checkVictory(captureNode(withRebels, player.id, player.squads[0]!.id, capital), content)
const absorbed = checkVictory({ ...captured, turn: captured.turn + content.balance.conquest.capitalRecoveryTurns }, content)
assert(absorbed.factions.find(f => f.id === fallen.id)?.defeated)
assert(absorbed.log.some(e => e.type === 'region-absorbed'))
const survivingRebels = absorbed.rebellions.find(r => r.nodeId === rebelNode.id)!
console.log('8A absorption:', { node: rebelNode.id, owner: absorbed.nodes.find(n => n.id === rebelNode.id)?.owner, against: survivingRebels.against, defeated: fallen.id })

const neighbours = (node: string) => [...adjacentNodes(node, content), ...seaNeighbours(node, content)]
const origin = player.squads[0]!.nodeId
const site = centralNodes(game, content).find(node => node !== origin && !neighbours(origin).includes(node)
  && neighbours(node).some(n => n !== origin && !neighbours(origin).includes(n)))!
assert(site, 'fixture requires a central node separated from the squad')
const isolatedNeighbour = neighbours(site).find(n => n !== origin && !neighbours(origin).includes(n))!
const isolated = {
  ...game,
  nodes: game.nodes.map(n => ({ ...n, owner: n.id === origin || n.id === isolatedNeighbour ? player.id : null })),
  factions: game.factions.map(f => ({ ...f, squads: f.id === player.id ? player.squads : [] })),
  tension: { ...game.tension, value: content.balance.uprising.greatThreshold },
}
const uprising = checkUprisings(isolated, content)
const spawned = uprising.rebellions.find(r => r.nodeId === site)
assert(spawned, 'fixture must produce an uprising at the isolated site')
console.log('8A uprising:', { origin, isolatedNeighbour, spawned: spawned.nodeId, ownedMovesFromOrigin: neighbours(origin).filter(n => uprising.nodes.some(x => x.id === n && x.owner === player.id)) })

const numberOfBytes = 8 * 1024 * 1024
assert.deepEqual(SAVE_LIMITS, { maxBytes: numberOfBytes, maxDepth: 32 })
assert.equal(saveTextProblem(' '.repeat(numberOfBytes)), null)
assert.match(saveTextProblem(' '.repeat(numberOfBytes + 1))!, /너무 큽니다/)
const nested = (depth: number) => '['.repeat(depth) + '0' + ']'.repeat(depth)
assert.equal(saveTextProblem(nested(32)), null)
assert.match(saveTextProblem(nested(33))!, /너무 깊습니다/)
console.log('8R import: exact 8 MiB and 32 levels accepted by preflight; one over each rejected')

const color = (hex: string) => luminance(hex.match(/../g)!.map(n => Number.parseInt(n, 16)))
for (const [description, bg] of [['training card', 'f3f8ef'], ['wanted row', 'fff6d6']]) {
  const ratio = (color(bg!) + 0.05) / (color('e6e9ef') + 0.05)
  console.log('8B dark text on ' + description + ':', ratio.toFixed(2) + ':1')
}

const redGame = Array.from({ length: 10 }, (_, i) => newGame({
  seed: i + 1, playerRegion: 'johto', playerTrainer: 'ethan',
  gender: 'male', length: 36, starterChoice: 'cyndaquil',
}, content)).find(s => s.factions.some(f => f.id === 'kanto' && f.trainerId === 'red'))
assert(redGame)
const hideoutGame = advanceQuests({ ...redGame, turn: 5 }, content)
const hideout = hideoutGame.rebellions.find(r => r.kind === 'hideout' && r.against === 'kanto')
assert(hideout, 'Red quest must have spawned its hideout')
const invader = hideoutGame.factions.find(f => f.id === 'johto')!
const squad = invader.squads[0]!
const started = checkVictory(captureNode(hideoutGame, invader.id, squad.id, content.capitals.kanto!), content)
const inherited = checkVictory({ ...started, turn: started.turn + content.balance.conquest.capitalRecoveryTurns }, content)
const adjacent = adjacentNodes(hideout.nodeId, content).find(n => inherited.nodes.some(x => x.id === n && x.owner === invader.id))!
assert(adjacent)
const besideHideout = { ...inherited, factions: inherited.factions.map(f => f.id === invader.id
  ? { ...f, squads: f.squads.map(q => q.id === squad.id ? { ...q, nodeId: adjacent } : q) }
  : f) }
const units = recommendFormation(invader.pokemon
  .filter(mon => squad.pokemonIds.includes(mon.id)).map(mon => ({ pokemonId: mon.id, species: mon.species })), 'attacker', 'war', content)
console.log('8A inherited hideout:', {
  node: hideout.nodeId,
  owner: inherited.nodes.find(n => n.id === hideout.nodeId)?.owner,
  against: inherited.rebellions.find(r => r.id === hideout.id)?.against,
  blocker: commandBlocker(besideHideout, { type: 'invade', faction: invader.id, squadId: squad.id, target: hideout.nodeId, units, tactic: 'aggressive' }, content),
})
