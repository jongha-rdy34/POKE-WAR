import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import { readSave } from '../../../src/persistence/saves.ts'
import { newGame } from '../../../src/systems/index.ts'

const pack = parseContentPack(readContentDir('content'))
const clean = newGame({ seed: 12, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const loaded = readSave(serialize(clean), pack)
assert(loaded.ok)
assert.deepEqual(JSON.parse(serialize(loaded.state)), JSON.parse(serialize(clean)))
assert.deepEqual(loaded.repaired, [])
console.log('Healthy current-version save round-trips with no state changes or repair notices.')
for (const fixture of ['drag-bug-hoenn-y1m1.json', 'drag-bug-johto-y2m10.json']) {
  const original = readFileSync('e2e/fixtures/' + fixture, 'utf8')
  const result = readSave(original, pack)
  assert(result.ok)
  console.log(fixture, 'loads; repair notices:', result.repaired.length)
}

// Run the real hook with only React scheduling and browser event delivery replaced.
const source = readFileSync('src/ui/panels/pointer-drag.ts', 'utf8')
const hookModule = { exports: {} as Record<string, unknown> }
const listeners = new Map<string, (event: object) => void>()
const pendingTimers = new Set<number>()
const drops: Array<{ id: string; place: string }> = []
let timer = 0
let scrolls = 0
let drag: unknown
const zone = { dataset: { drop: 'bench' } }
const window = {
  innerHeight: 600,
  addEventListener: (type: string, handler: (event: object) => void) => listeners.set(type, handler),
  removeEventListener: (type: string) => listeners.delete(type),
  setTimeout: () => { pendingTimers.add(++timer); return timer },
  clearTimeout: (id: number) => pendingTimers.delete(id),
  scrollBy: () => { scrolls++ },
}
const document = { elementFromPoint: () => ({ closest: (s: string) => s === '[data-drop]' ? zone : null }) }
const react = {
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => unknown) => fn(),
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value, (next: unknown) => { drag = next }],
}
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } })
runInNewContext(compiled.outputText, { exports: hookModule.exports, require: () => react, window, document })
const hook = hookModule.exports.usePointerDrag as (onDrop: (id: string, target: { place: string }) => void) =>
  { start: (id: string) => (event: object) => void }
const { start } = hook((id, target) => drops.push({ id, place: target.place }))
const point = (pointerId: number, x: number, y: number, interactive = false) => ({
  pointerId, button: 0, clientX: x, clientY: y,
  target: { closest: () => interactive ? {} : null },
  preventDefault() {},
})
const emit = (type: string, event: object) => listeners.get(type)?.(event)

start('select')(point(1, 10, 20, true))
assert.equal(listeners.size, 0)
start('cancelled')(point(1, 10, 20))
emit('pointermove', point(1, 10, 590))
assert(drag)
assert.equal(scrolls, 1)
emit('keydown', { key: 'Escape' })
assert.equal(drag, null)
assert.equal(listeners.size, 0)
assert.equal(pendingTimers.size, 0)
assert.equal(drops.length, 0)
console.log('Interactive target ignored; edge scroll starts; Escape clears listeners and timer without dropping.')

start('dragged-by-pointer-1')(point(1, 10, 20))
emit('pointermove', point(1, 30, 200))
emit('pointerup', point(2, 50, 300))
assert.deepEqual(drops, [{ id: 'dragged-by-pointer-1', place: 'bench' }])
console.log('Confirmed regression: pointer 2 released the item held by pointer 1.')

