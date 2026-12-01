import assert from 'node:assert/strict'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { playAiTurn } from '../../../src/ai/index.ts'
import { serialize } from '../../../src/core/serialize.ts'
import { loadGame } from '../../../src/systems/save.ts'
import { advanceMonth, newGame } from '../../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const start = newGame({ seed: 1, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
function advance(state: typeof start, months: number) {
  for (let i = 0; i < months && state.status === 'playing'; i++) {
    state = advanceMonth(playAiTurn(state, pack), pack)
  }
  return state
}
const midpoint = advance(start, 18)
assert.deepEqual(advance(loadGame(serialize(midpoint), pack), 18), advance(midpoint, 18))
console.log('AI + save round-trip: OK')
