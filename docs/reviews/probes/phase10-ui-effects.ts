import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import * as persistence from '../../../src/persistence/saves.ts'
import { newGame } from '../../../src/systems/index.ts'

function loadModule(path: string, mocks: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const mod = { exports: {} as Record<string, unknown> }
  const source = readFileSync(path, 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } })
  runInNewContext(outputText, { exports: mod.exports, require: (id: string) => mocks[id], ...globals })
  return mod.exports
}

const pack = parseContentPack(readContentDir('content'))
const state = newGame({ seed: 12, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const broken = JSON.parse(serialize(state))
broken.factions.find((f: { id: string }) => f.id === 'kanto').squads[0].pokemonIds.push('unknown')
const file = new File([JSON.stringify(broken)], 'repair.json', { type: 'application/json' })
const repair = persistence.readSave(await file.text(), pack)
assert(repair.ok && repair.repaired.length === 1)
const states: unknown[] = []
const messages: string[] = []
const store = persistence.memoryStore()
const { useSaves } = loadModule('src/ui/saves.ts', {
  '../core/serialize.ts': { serialize },
  '../persistence/saves.ts': { ...persistence, memoryStore: () => store },
  react: {
    useState: (initial: unknown) => {
      const index = states.push(initial) - 1
      return [initial, (value: unknown) => {
        states[index] = value
        if (typeof value === 'string') messages.push(value)
      }]
    },
    useMemo: (fn: () => unknown) => fn(),
    useEffect: () => {},
    useCallback: (fn: unknown) => fn,
  },
})
const saves = (useSaves as (content: typeof pack) => { importFile(file: File): Promise<unknown> })(pack)
assert(await saves.importFile(file))
assert(messages.some(m => m.includes('세이브를 고쳐서 불러왔습니다')))
assert.equal(states[3], null)
assert.equal((await store.list()).length, 1)
console.log('Confirmed regression: a successful import writes the repaired save but clears the repair notice before returning.')

// Only the browser/React scheduling is modeled. Effects and click/key handlers are from the app.
let active: Element
let inert = false
class Element {
  isConnected = true
  readonly background: boolean
  constructor(background = false) { this.background = background }
  focus() { if (this.isConnected && (!this.background || !inert)) active = this }
  hasAttribute() { return false }
}
const body = new Element()
const opener = new Element(true)
const ok = new Element()
const keyListeners = new Map<string, (e: object) => void>()
const doc = {
  body,
  get activeElement() { return active },
  addEventListener: (type: string, f: (e: object) => void) => keyListeners.set(type, f),
  removeEventListener: (type: string) => keyListeners.delete(type),
}
type VNode = { tag: string; props: { children?: unknown; onClick?: () => void; onKeyDown?: (event: object) => void; ref?: { current: unknown } } }
const effects: Array<() => void | (() => void)> = []
const jsx = (tag: string, props: VNode['props']): VNode => {
  if (props.ref) props.ref.current = tag === 'button' ? ok : { querySelectorAll: () => [ok] }
  return { tag, props }
}
const react = {
  useState: (init: unknown) => [typeof init === 'function' ? init() : init, () => {}],
  useRef: (current: unknown) => ({ current }),
  useEffect: (fn: () => void | (() => void)) => effects.push(fn),
}
const ui = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-dom': { createPortal: (node: unknown) => node }, '../map/Sprite.tsx': {} }
const globals = { document: doc, HTMLElement: Element, queueMicrotask }
function nodes(value: unknown): VNode[] {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const node = value as VNode
  return [node, ...nodes(node.props.children)]
}

const eventModal = loadModule('src/ui/modals/EventModal.tsx', ui, globals).EventModal as (props: object) => VNode
for (const method of ['confirm', 'Escape']) {
  active = opener
  inert = false
  let closed = false
  const view = eventModal({ content: pack, event: { title: 'Probe', tone: 'world', text: 'Probe' }, left: 0, onClose: () => { closed = true } })
  inert = true
  const cleanup = effects.splice(0).map(fn => fn())
  assert.equal(active, ok)
  for (const shiftKey of [false, true]) {
    let trapped = false
    nodes(view).find(n => n.props.onKeyDown)!.props.onKeyDown!({ key: 'Tab', shiftKey, preventDefault: () => { trapped = true } })
    assert(trapped)
  }
  if (method === 'confirm') nodes(view).find(n => n.tag === 'button')!.props.onClick!()
  else keyListeners.get('keydown')!({ key: 'Escape', preventDefault() {} })
  assert(closed)
  cleanup.forEach(fn => fn?.())
  active = body
  inert = false
  await Promise.resolve()
  assert.equal(active, opener)
}
console.log('10R EventModal effects return focus on final confirm and Escape in the modeled DOM.')

const tutorial = loadModule('src/ui/modals/Tutorial.tsx', ui, globals).Tutorial as (props: object) => VNode
// Settings unmounts the clicked menu item as it opens the tutorial; the Settings toggle remains.
active = opener
opener.isConnected = true
const view = tutorial({ onClose: () => {} })
inert = true
const cleanups = effects.splice(0).map(fn => fn())
assert.equal(active, ok)
opener.isConnected = false
nodes(view).find(n => n.tag === 'button')!.props.onClick!()
cleanups.forEach(fn => fn?.())
active = body
inert = false
await Promise.resolve()
assert.equal(active, body)
console.log('Confirmed regression: Tutorial has no focus fallback after its Settings opener is removed.')


// The rendered tactic tip interpolates this literal; compare it to the content used by simulate.
const preBattle = readFileSync('src/ui/screens/PreBattle.tsx', 'utf8')
const displayed = /value: 'preserve', label: '[^']+', hint: 'HP (\d+)%/.exec(preBattle)
assert.equal(Number(displayed?.[1]), 30)
assert.equal(pack.balance.battle.preserveHpThreshold, 0.15)
console.log('Confirmed mismatch: the pre-battle text says 30%, battle content sets withdrawal to 15%.')

const css = readFileSync('src/ui/app.css', 'utf8')
const block = /@media \(prefers-color-scheme: dark\) \{\n([\s\S]*?)\n\}\n/
const normalized = css.replace(/\r\n/g, '\n')
assert(block.test(normalized))
assert.equal(block.test(normalized.replace(/\n/g, '\r\n')), false)
console.log('Confirmed test portability issue: the dark-rule match accepts LF and rejects CRLF.')

