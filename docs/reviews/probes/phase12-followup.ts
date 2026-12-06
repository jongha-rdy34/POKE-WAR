import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { parseContentPack } from '../../../src/content/load.ts'
import { serialize } from '../../../src/core/serialize.ts'
import type { GameEvent } from '../../../src/core/types.ts'
import { newGame } from '../../../src/systems/index.ts'
import * as persistence from '../../../src/persistence/saves.ts'
import { highlights } from '../../../src/ui/highlights.ts'
import { roleEffects, roleEffectLines, tacticHint } from '../../../src/ui/battle-text.ts'

const pack = parseContentPack(readContentDir('content'))
function loadModule(path: string, mocks: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const module = { exports: {} as Record<string, unknown> }
  const source = readFileSync(path, 'utf8') + (path.endsWith('/NewGame.tsx') ? '\nexport { LegendSprite };' : '')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } })
  runInNewContext(outputText, { exports: module.exports, require: (id: string) => mocks[id], ...globals })
  return module.exports
}

const listeners = new Map<string, (e: object) => void>()
const drops: string[] = []
const mockWindow = {
  innerHeight: 600,
  addEventListener: (type: string, f: (e: object) => void) => listeners.set(type, f),
  removeEventListener: (type: string) => listeners.delete(type),
  setTimeout: () => 1,
  clearTimeout: () => {},
  scrollBy: () => {},
}
let drag: { id: string } | null
const refs = { useRef: (current: unknown) => ({ current }) }
const { usePointerDrag } = loadModule('src/ui/panels/pointer-drag.ts', {
  react: { ...refs, useEffect: (f: () => unknown) => f(), useCallback: (f: unknown) => f, useState: () => [null, (next: typeof drag) => { drag = next }] },
}, {
  window: mockWindow,
  document: { elementFromPoint: () => ({ closest: (s: string) => s === '[data-drop]' ? { dataset: { drop: 'bench' } } : null }) },
})
const hook = usePointerDrag as (onDrop: (id: string) => void) => { start: (id: string) => (e: object) => void }
const { start } = hook(id => drops.push(id))
const point = (pointerId: number, clientX: number) => ({
  pointerId, clientX, clientY: 50, button: 0,
  target: { closest: () => null }, preventDefault() {},
})
const emit = (type: string, event: object) => listeners.get(type)?.(event)
start('first')(point(1, 0))
emit('pointermove', point(1, 30))
emit('pointermove', point(2, 60))
emit('pointerup', point(2, 60))
emit('pointercancel', point(2, 60))
assert.deepEqual(drops, [])
emit('pointerup', point(1, 60))
assert.deepEqual(drops, ['first'])
console.log('#7 original foreign move/up/cancel are ignored.')
start('original')(point(1, 0))
emit('pointermove', point(1, 30))
assert.equal(drag!.id, 'original')
start('replacement')(point(2, 0))
assert.equal(drag!.id, 'original')
emit('pointerup', point(1, 60))
emit('pointermove', point(2, 30))
emit('pointerup', point(2, 60))
assert.deepEqual(drops, ['first', 'original'])
console.log('12R pointer ownership: second pointerdown does not replace the original.')

const saved = newGame({ seed: 12, playerRegion: 'kanto', playerTrainer: 'red', gender: 'male', length: 36, starterChoice: 'charmander' }, pack)
const broken = JSON.parse(serialize(saved))
broken.factions.find((f: { id: string }) => f.id === 'kanto').squads[0].pokemonIds.push('unknown')
const file = new File([JSON.stringify(broken)], 'repair.json')
const states: unknown[] = []
const store = persistence.memoryStore()
const { useSaves } = loadModule('src/ui/saves.ts', {
  '../core/serialize.ts': { serialize },
  '../persistence/saves.ts': { ...persistence, memoryStore: () => store },
  react: {
    ...refs,
    useState: (initial: unknown) => {
      const index = states.push(initial) - 1
      return [initial, (value: unknown) => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
    useMemo: (f: () => unknown) => f(),
    useEffect: () => {},
    useCallback: (f: unknown) => f,
  },
})
const saves = (useSaves as (content: typeof pack) => { importFile(file: File): Promise<unknown>; autosave(game: typeof saved, slot: number): Promise<void> })(pack)
const restored = await saves.importFile(file) as typeof saved
assert(restored)
assert.equal((await store.list()).length, 1)
await saves.autosave(restored, 1)
assert(states.some(v => typeof v === 'string' && v.includes('세이브를 고쳐서 불러왔습니다')))
console.log('#7 repair notice survives import and a subsequent successful autosave.')

assert.match(tacticHint('preserve', pack), /HP 15%/)
const tuned = { ...pack, balance: { ...pack.balance, battle: { ...pack.balance.battle, preserveHpThreshold: 0.22 } } }
assert.match(tacticHint('preserve', tuned), /HP 22%/)
assert.match(roleEffects(pack), /받는 −15%.*주는 \+5%·받는 −7%.*주는 \+15%·받는 \+15%/)
assert.equal(pack.balance.quests.questRewardLevel, 70)
console.log('Tactic and role captions use the active balance; quest level is 70.')

let active: Element
function focusElement(element: Element) { active = element }
let inert = false
class Element {
  isConnected = true
  disabled = false
  readonly background: boolean
  constructor(background = false) { this.background = background }
  focus() { if (this.isConnected && !this.disabled && (!this.background || !inert)) focusElement(this) }
  matches(selector: string) { return selector === ':disabled' && this.disabled }
  hasAttribute(name: string) { return name === 'disabled' && this.disabled }
}
const body = new Element()
const opener = new Element(true)
const settings = new Element(true)
const ok = new Element()
const document = {
  body,
  documentElement: { style: { overflow: 'scroll' } },
  get activeElement() { return active },
  addEventListener: (type: string, f: (e: object) => void) => listeners.set(type, f),
  removeEventListener: (type: string) => listeners.delete(type),
  querySelector: (selector: string) => selector.includes('button:not') ? settings : ({
    scrollIntoView: () => {},
    getBoundingClientRect: () => ({ x: 10, y: 10, width: 200, height: 200 }),
  }),
}
type VNode = { tag: string; props: { children?: unknown; ref?: { current: unknown }; onClick?: () => void } }
const jsx = (tag: string, props: VNode['props']): VNode => {
  if (props.ref) props.ref.current = tag === 'button' ? ok : { querySelectorAll: () => [ok] }
  return { tag, props }
}
const effects: Array<() => void | (() => void)> = []
const useEffect = (f: () => void | (() => void)) => effects.push(f)
const react = { ...refs, useEffect, useLayoutEffect: useEffect, useState: (init: unknown) => [typeof init === 'function' ? init() : init, () => {}] }
const ui = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-dom': { createPortal: (node: unknown) => node }, '../map/Sprite.tsx': {} }
const frames = new Map<number, () => void>()
let frame = 0
const globals = {
  document, HTMLElement: Element, queueMicrotask,
  requestAnimationFrame: (fn: () => void) => { frames.set(++frame, fn); return frame },
  cancelAnimationFrame: (id: number) => frames.delete(id),
}
function buttons(value: unknown): VNode[] {
  if (Array.isArray(value)) return value.flatMap(buttons)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const node = value as VNode
  return node.tag === 'button' ? [node] : buttons(node.props.children)
}
const tutorial = loadModule('src/ui/modals/Tutorial.tsx', ui, globals).Tutorial as (props: object) => VNode
for (const method of ['skip', 'Escape']) {
  active = opener
  opener.isConnected = true
  let closed = false
  const view = tutorial({ content: pack, onClose: () => { closed = true }, fallbackFocus: () => settings })
  inert = true
  opener.isConnected = false
  const cleanup = effects.splice(0).map(f => f())
  assert.equal(document.documentElement.style.overflow, 'hidden')
  assert.equal(active, ok)
  const [id, update] = [...frames.entries()][0]!
  frames.delete(id)
  update()
  assert.equal(frames.size, 1)
  if (method === 'skip') buttons(view)[0]!.props.onClick!()
  else emit('keydown', { key: 'Escape', preventDefault() {} })
  assert(closed)
  cleanup.forEach(fn => fn?.())
  inert = false
  active = body
  await Promise.resolve()
  assert.equal(active, settings)
  assert.equal(document.documentElement.style.overflow, 'scroll')
  assert.equal(frames.size, 0)
}
console.log('#7 tutorial returns to Settings on Skip and Escape and clears the scroll lock and frame.')

const modal = loadModule('src/ui/modals/EventModal.tsx', ui, globals).EventModal as (props: object) => VNode
const ending: GameEvent[] = [{ type: 'game-ended', turn: 36, reason: 'length-reached' }]
const event = highlights(ending, 0, 'kanto', pack, { result: { reason: 'score', winner: 'kanto', scores: { kanto: 300 } } })[0]!
assert.equal(event.ending?.kind, '기한 점수 승리')
assert.equal(highlights(ending, ending.length, 'kanto', pack).length, 0)
for (const disabledAfterOpen of [false, true]) {
  active = opener
  opener.isConnected = true
  opener.disabled = false
  let closed = false
  const view = modal({ content: pack, event, left: 0, onClose: () => { closed = true } })
  inert = true
  opener.disabled = disabledAfterOpen
  const cleanup = effects.splice(0).map(f => f())
  assert.equal(active, ok)
  buttons(view)[0]!.props.onClick!()
  assert(closed)
  cleanup.forEach(f => f?.())
  inert = false
  active = body
  await Promise.resolve()
  assert.equal(active, disabledAfterOpen ? settings : opener)
}
console.log('12R ending focus: a live control gets focus when the opener is disabled.')



const { checkVictory } = await import('../../../src/systems/conquest/victory.ts')
const capital = pack.capitals.johto!
const switched = (game: typeof saved, owner: string, turn: number, from: string): typeof saved => ({
  ...game, turn,
  nodes: game.nodes.map(node => node.id === capital ? { ...node, owner } : node),
  log: [...game.log, { turn, type: 'node-captured', nodeId: capital, faction: owner, from }],
})
const firstLoss = checkVictory(switched(saved, 'hoenn', 8, 'johto'), pack)
const laterCapture = checkVictory(switched(firstLoss, 'kanto', 9, 'hoenn'), pack)
assert.equal(firstLoss.factions.find(f => f.id === 'johto')!.capitalLostTurn, 8)
assert.equal(laterCapture.factions.find(f => f.id === 'johto')!.capitalLostTurn, 8)
assert.equal(highlights(laterCapture.log, firstLoss.log.length, 'kanto', pack, { ownerOf: () => 'kanto' })[0]?.countdown?.left, pack.balance.conquest.capitalRecoveryTurns - 1)
console.log('12R the remaining countdown is queued when a third faction takes the occupied capital.')

function flatten(value: unknown): VNode[] {
  if (Array.isArray(value)) return value.flatMap(flatten)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const node = value as VNode
  if (typeof node.tag === 'function') return flatten((node.tag as (p: object) => unknown)(node.props))
  return [node, ...flatten(node.props.children)]
}
const { NewGame } = loadModule('src/ui/screens/NewGame.tsx', {
  'react/jsx-runtime': { jsx, jsxs: jsx },
  react: { useId: () => 'probe', useState: react.useState },
  '../assets.ts': { trainerImage: () => null, regionMapImage: () => null, regionLegends: () => [] },
  '../components/TrainerPortrait.tsx': {},
  '../map/Sprite.tsx': {},
}, { crypto })
const cards = flatten((NewGame as (props: object) => unknown)({ content: pack, onStart: () => {} }))
assert(cards.some(n => n.tag === 'input'))
assert.equal(cards.filter(n => n.tag === 'img' && (n.props as { className?: string }).className?.includes('legend-sprite still')).length, 6)
console.log('12R all six still sprites render when animated entries are absent.')



const screenMocks = {
  react: {},
  'react/jsx-runtime': { jsx: (tag: string, props: VNode['props']) => ({ tag, props }), jsxs: (tag: string, props: VNode['props']) => ({ tag, props }) },
  '../../ai/team.ts': await import('../../../src/ai/team.ts'),
  '../../systems/battle/deploy.ts': await import('../../../src/systems/battle/deploy.ts'),
  '../../systems/battle/formation.ts': await import('../../../src/systems/battle/formation.ts'),
  '../../systems/roster/recovery.ts': await import('../../../src/systems/roster/recovery.ts'),
  '../../systems/roster/stats.ts': await import('../../../src/systems/roster/stats.ts'),
  '../battle-text.ts': { roleEffects, roleEffectLines, tacticHint },
  '../panels/pointer-drag.ts': { usePointerDrag: () => ({ drag: null, start: () => () => {} }) },
  '../components/Reason.tsx': {},
  '../components/TrainerPortrait.tsx': {},
  '../components/TypeMark.tsx': {},
  '../map/Sprite.tsx': {},
  '../reasons.ts': {},
}
const stateValues: unknown[] = []
let cursor = 0
screenMocks.react = {
  useMemo: (f: () => unknown) => f(),
  useState: (init: unknown) => {
    const index = cursor++
    if (!(index in stateValues)) stateValues[index] = typeof init === 'function' ? init() : init
    return [stateValues[index], (next: unknown) => {
      stateValues[index] = typeof next === 'function' ? next(stateValues[index]) : next
    }]
  },
}
const screen = loadModule('src/ui/screens/PreBattle.tsx', screenMocks).PreBattle as (props: object) => VNode
function renderBattle() {
  cursor = 0
  return buttons(screen({ content: pack, game: saved, kind: 'war', title: 'Probe', description: '', onStart: () => {}, onCancel: () => {} }))
}
type ButtonAttrs = { className?: string; 'aria-label'?: string }
const attrs = (n: VNode) => n.props as VNode['props'] & ButtonAttrs
const occupied = (ns: VNode[]) => ns.filter(n => attrs(n).className?.startsWith('slot') && !attrs(n)['aria-label']?.includes('빈 칸'))
const first = occupied(renderBattle())[0]!
const name = attrs(first)['aria-label']!.split(': ')[1]!
first.props.onClick!()
const rosterButton = renderBattle().find(n => attrs(n).className === 'pick on' && attrs(n)['aria-label']?.startsWith(name + ' Lv'))!
rosterButton.props.onClick!()
const remaining = occupied(renderBattle())[0]!
assert.doesNotThrow(() => remaining.props.onClick!())
console.log('12R formation selection clears after removal and the next occupied cell is usable.')


const { checkUprisings, truceForces } = await import('../../../src/systems/unrest/uprising.ts')
const legacy = JSON.parse(serialize({ ...saved, turn: 13, tension: { ...saved.tension, value: pack.balance.uprising.greatThreshold }, log: [
  ...saved.log, { turn: 10, type: 'uprising-ended', faction: 'kanto', tension: 70 },
] }))
const loaded = persistence.readSave(JSON.stringify(legacy), pack)
delete legacy.difficulty
legacy.schemaVersion = 14
const migrated = persistence.readSave(JSON.stringify(legacy), pack)
assert(loaded.ok && migrated.ok)
for (const state of [loaded.state, migrated.state]) {
  assert.equal(checkUprisings(state, pack).rebellions.length, 0)
  const over = checkUprisings({ ...state, turn: 14 }, pack)
  assert(over.rebellions.length > 0)
  assert(truceForces({ ...over, turn: 15 }, pack).length > 0)
  assert.equal(truceForces({ ...over, turn: 16 }, pack).length, 0)
}
console.log('D7 current and v14-migrated saves: cooldown blocks turn 13, permits 14, truce expires on turn 16.')

// Drive the component's actual error handler, then render with the updated React state.
let failed = false
const spriteModule = loadModule('src/ui/screens/NewGame.tsx', {
  'react/jsx-runtime': { jsx, jsxs: jsx },
  react: { useState: () => [failed, (value: boolean) => { failed = value }] },
  '../assets.ts': {},
  '../components/TrainerPortrait.tsx': {},
  '../map/Sprite.tsx': {},
})
const renderSprite = spriteModule.LegendSprite as (props: object) => { props: { src: string; onError(): void } }
const imageProps = { species: 'mewtwo', gif: 'mewtwo.gif', still: 'mewtwo.png', i: 0 }
const gif = renderSprite(imageProps)
assert.equal(gif.props.src, 'mewtwo.gif')
gif.props.onError()
assert.equal(renderSprite(imageProps).props.src, 'mewtwo.png')
console.log('12R region card error handler changes failed GIF to the still sprite.')


const starterFaction = saved.factions.find(f => f.controller === 'player')!
const { addPokemon } = await import('../../../src/systems/roster/pokemon.ts')
const reward = addPokemon(saved, starterFaction.id, 'articuno', 40, pack).state
const rewardedFaction = reward.factions.find(f => f.id === starterFaction.id)!
assert.equal(reward.log.some(e => e.type === 'capture-succeeded'), false)
const goalModule = loadModule('src/ui/components/FirstGoal.tsx', { 'react/jsx-runtime': { jsx, jsxs: jsx } })
const goalStart = goalModule.goalStart as (f: typeof starterFaction) => unknown
const firstGoal = goalModule.FirstGoal as (props: object) => VNode
const rewardText = flatten(firstGoal({ start: goalStart(starterFaction), faction: rewardedFaction, onClose: () => {} }))
assert(rewardText.some(el => el.tag === 'strong' && el.props.children === '🎉 잡았다!'))
console.log('D4: a non-capture reward completes the capture goal.')
