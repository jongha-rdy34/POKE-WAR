import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { gameMetrics } from '../../../scripts/lib/ai-report.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { newGame } from '../../../src/systems/index.ts'
import { checkUprisings, reachable } from '../../../src/systems/unrest/uprising.ts'
import { planMonth, type Candidate } from '../../../src/ai/plan.ts'
import { battleFactors } from '../../../src/ui/battle-factors.ts'
import type { BattleLog } from '../../../src/systems/battle/types.ts'

const pack = parseContentPack(readContentDir('content'))
const start = newGame({ seed: 31, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const player = start.factions.find(f => f.id === 'kanto')!
const base = {
  ...start,
  factions: start.factions.map(f => f.id === player.id ? f : { ...f, squads: [] }),
  tension: { ...start.tension, value: pack.balance.uprising.greatThreshold },
}

const origin = player.squads[0]!.nodeId
const owned = (...ids: string[]) => base.nodes.map(n => ({ ...n, owner: ids.includes(n.id) ? player.id : null }))
const isolated = { ...base, nodes: owned(origin, 'fortree-city') }
assert.equal(reachable(isolated, 'lilycove-city', pack), false)
assert(!checkUprisings(isolated, pack).rebellions.some(r => r.nodeId === 'lilycove-city'))
console.log('9R original isolated Lilycove case: no uprising')

const gate = 'fortree-city'
const target = 'lilycove-city'
const edge = (from: string, to: string) => ({ ...pack.connections[0]!, from, to, kind: 'land' as const })
const chain = { ...pack, regions: pack.regions.map(r => ({ ...r, edges: [] })), connections: [edge(origin, gate), edge(gate, target)] }
let witnessed = false
for (let seed = 1; seed <= 200; seed++) {
  const result = checkUprisings({ ...base, seed, nodes: owned(origin, gate, target) }, chain)
  const order = result.rebellions.map(r => r.nodeId)
  if (order[0] !== target || order[1] !== gate) continue
  const after = reachable(result, target, chain)
  assert.equal(after, false)
  console.log('9R simultaneous uprising regression:', { seed, order, reachableAfterSeizure: after })
  witnessed = true
  break
}
assert(witnessed, 'expected a seed testing both sites in dependency order')

const capped = { ...pack, balance: { ...pack.balance, ai: { ...pack.balance.ai, actionsPerMonth: 3, maxDomainShare: 0.34 } } }
const action = (key: string, utility: number, urgent = false, reject = false): Candidate => ({
  domain: 'military', key, utility, urgent, run: s => reject ? null : s,
})
const empty = () => []
const military = () => [action('first', 0.99), action('urgent-rejected', 0.9, true, true), action('ordinary', 0.8)]
const result = planMonth(start, { content: capped, faction: player.id, budget: { left: 10 } }, { economy: empty, power: empty, league: empty, quest: empty, military })
const decisions = result.trace.map(t => t.key)
assert.deepEqual(decisions, ['first', 'ordinary'])
console.log('9A military cap 1, rejected urgent option:', decisions)

const metrics = gameMetrics(31, { ...start, log: [
  { turn: 5, type: 'invasion', faction: 'kanto', defender: 'johto', nodeId: gate, won: true, champion: false, garrison: false },
  { turn: 5, type: 'node-captured', faction: 'kanto', nodeId: gate, from: 'johto' },
  { turn: 5, type: 'invasion', faction: 'johto', defender: 'kanto', nodeId: gate, won: true, champion: false, garrison: false },
  { turn: 5, type: 'node-captured', faction: 'johto', nodeId: gate, from: 'kanto' },
] }, [], 0, pack).defense
assert.deepEqual([metrics.lost, metrics.tried, metrics.retaken], [2, 2, 2])
console.log('9A same-month recapture metric:', { trueRetakes: 1, reported: metrics.retaken })

const unit = (unit: number, species: string, side: 'attacker' | 'defender', hpStart: number, hpEnd: number) => ({
  unit, pokemonId: String(unit), species, side, level: 40, maxHp: 100, hpStart, hpEnd, start: { x: 0, y: unit }, fainted: hpEnd === 0, withdrawn: false, moves: [],
})
const log: BattleLog = {
  kind: 'war', grid: { width: 12, height: 8 }, ticksPerSecond: 10,
  units: [unit(0, 'pikachu', 'attacker', 100, 100), unit(1, 'charmander', 'attacker', 100, 100), unit(2, 'pidgey', 'defender', 1, 0), unit(3, 'rattata', 'defender', 50, 0)],
  events: [
    { tick: 1, type: 'damage', unit: 0, target: 2, amount: 90, hpAfter: 0, effectiveness: 1 },
    { tick: 1, type: 'faint', unit: 2, by: 0 },
    { tick: 1, type: 'damage', unit: 1, target: 3, amount: 50, hpAfter: 0, effectiveness: 1 },
    { tick: 1, type: 'faint', unit: 3, by: 1 },
  ],
  result: { winner: 'attacker', reason: 'wipeout', ticks: 1 },
}
const factors = battleFactors(log, 'attacker', pack)
assert(factors[0]?.includes('피카츄') && factors[0].includes('64%'))
console.log('9B X2 overkill fixture:', { hpRemoved: [1, 50], factors })

const css = readFileSync('src/ui/app.css', 'utf8')
const getHex = (pattern: RegExp) => {
  const value = pattern.exec(css)?.[1]
  assert(value, String(pattern))
  return value
}
const darkRoot = /@media \(prefers-color-scheme: dark\)\s*\{([^}]+)\}/.exec(css)?.[1]
assert(darkRoot)
const token = (name: string) => {
  const value = new RegExp('--' + name + ': #([a-f0-9]{6})').exec(darkRoot)?.[1]
  assert(value, name)
  return value
}
const fg = getHex(/:root:not\(\[data-theme="light"\]\) \{ color: #([a-f0-9]{6});/)
const page = getHex(/:root:not\(\[data-theme="light"\]\) \{ color: #[a-f0-9]{6}; background: #([a-f0-9]{6});/)
const luminance = (hex: string) => hex.match(/../g)!.map(n => Number.parseInt(n, 16) / 255)
  .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
  .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i]!, 0)
const contrast = (x: string, y: string) => {
  const a = luminance(x), b = luminance(y)
  return ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2)
}
console.log('9C dark mode contrast', {
  training: contrast(fg, token('train-bg')), wanted: contrast(fg, token('wanted-bg')),
  disclaimer: contrast(getHex(/^\.disclaimer \{[^}]*color: #([a-f0-9]{6});/m), page),
  panelHeadingDetail: contrast(getHex(/^\.panel h3 small \{[^}]*color: #([a-f0-9]{6});/m), token('card')),
  incomeOnCard: contrast(getHex(/^\.resource-bar \.pos \{ color: #([a-f0-9]{6});/m), token('card')),
})

// Execute the component's registered effects in declaration order, without needing Chromium.
// The JSX adapter captures refs and handlers. It does not emulate browser inert or native Tab.
const module = { exports: {} as Record<string, unknown> }
const listeners = new Map<string, (event: { key: string; preventDefault(): void }) => void>()
const effects: Array<() => void | (() => void)> = []
class Element {
  isConnected = true
  focus() { if (this.isConnected) document.activeElement = this }
  hasAttribute() { return false }
}
const trigger = new Element()
const ok = new Element()
const body = new Element()
const document = {
  activeElement: trigger, body,
  addEventListener: (type: string, listener: (event: { key: string; preventDefault(): void }) => void) => listeners.set(type, listener),
  removeEventListener: (type: string) => listeners.delete(type),
}
let keydown: ((e: unknown) => void) | undefined
const jsx = (tag: string, props: { ref?: { current: unknown }; onKeyDown?: (e: unknown) => void }) => {
  if (tag === 'button' && props.ref) props.ref.current = ok
  if (props.onKeyDown && props.ref) {
    props.ref.current = { querySelectorAll: () => [ok] }
    keydown = props.onKeyDown
  }
  return props
}
const mocks: Record<string, unknown> = {
  react: { useRef: (current: unknown) => ({ current }), useEffect: (effect: () => void) => effects.push(effect) },
  'react-dom': { createPortal: (content: unknown) => content },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  '../map/Sprite.tsx': {},
}
const modal = readFileSync('src/ui/modals/EventModal.tsx', 'utf8')
const compiled = ts.transpileModule(modal, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } })
runInNewContext(compiled.outputText, { exports: module.exports, require: (id: string) => mocks[id], HTMLElement: Element, document })
const renderModal = module.exports.EventModal as (props: object) => unknown
let closeCalls = 0
renderModal({ content: {}, event: { title: 'Probe', tone: 'world', text: 'Probe' }, left: 0, onClose: () => closeCalls++ })
const cleanup = effects.map(effect => effect()).filter((f): f is () => void => typeof f === 'function')
assert.equal(document.activeElement, ok)
for (const shiftKey of [false, true]) {
  let stopped = false
  keydown!({ key: 'Tab', shiftKey, preventDefault: () => { stopped = true } })
  assert(stopped)
}
listeners.get('keydown')!({ key: 'Escape', preventDefault() {} })
assert.equal(closeCalls, 1)
ok.isConnected = false
document.activeElement = body
cleanup.forEach(fn => fn())
assert.equal(document.activeElement, body)
assert(modal.includes('document.body') && /<main[^>]+inert=/.test(readFileSync('src/ui/App.tsx', 'utf8')))
console.log('9R modal effect probe: Tab and Shift+Tab trapped; Esc reached callback; return to trigger failed (body focused)')
