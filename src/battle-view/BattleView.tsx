import { Application } from 'pixi.js'
import { useEffect, useRef, useState } from 'react'
import type { ContentPack } from '../content/load.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import { BattleScene } from './BattleScene.ts'
import { createPlayback } from './playback.ts'
import { CutIn, type CutInSpeed } from './CutIn.tsx'
import { advance, buildHolds, currentHold, PRESENTATION, START, type Hold, type Presentation } from './timeline.ts'
import { artImage } from '../ui/assets.ts'
import { moveView } from '../content/moves.ts'
import { announcements, nextLines, type Announcement } from './announce.ts'
import { createCryGate } from './cry-gate.ts'

const SPEEDS = [1, 2, 4] as const
/** Logical render width; the canvas is scaled by CSS to fit the window (review I1). */
const LOGICAL_WIDTH = 960
/** Gap kept below the controls so they stay inside the window. */
const BOTTOM_GAP = 16

/**
 * Width that fits both the available width and the window height left below the canvas top
 * (minus the playback controls), keeping the grid's aspect ratio.
 */
export function fitWidth(o: { availableWidth: number; windowHeight: number; canvasTop: number; controlsHeight: number; aspect: number }): number {
  const height = Math.max(160, o.windowHeight - o.canvasTop - o.controlsHeight - BOTTOM_GAP)
  return Math.floor(Math.max(0, Math.min(o.availableWidth, LOGICAL_WIDTH, height * o.aspect)))
}

interface Props {
  log: BattleLog
  content: ContentPack
  onFinished: () => void
  /** phase 12 L2: repeated cut-ins of a move run short; strong effects reduced. */
  cutInShort?: boolean
  reduceFx?: boolean
  /** Tests and previews pass their own; the shipped one otherwise. */
  presentation?: Presentation
  /** playtest-7 C5: a cut-in starts (or passes as a 4× toast) — the app plays the legend's cry. */
  onCutIn?: (species: string) => void
  /** playtest-8 S2: only the first cut-in of each legend in this battle calls onCutIn. */
  cryOnce?: boolean
}

const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Replays a BattleLog with PixiJS. Controls: 1x/2x/4x, pause, skip; FPS debug toggle. */
export function BattleView({ log, content, onFinished, cutInShort = true, reduceFx = false, presentation = PRESENTATION, onCutIn, cryOnce = true }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const speed = useRef<number>(1)
  const paused = useRef(false)
  const done = useRef(onFinished)
  const [ui, setUi] = useState({ speed: 1, paused: false, showFps: false, fps: 0, second: 0, ended: false, say: '' })
  // The cut-in on screen (hold index), or a 4× toast; set only when it changes.
  const [cut, setCut] = useState<{ hold: Hold; key: number; toast: boolean } | null>(null)

  const cutInRef = useRef(onCutIn)
  const cryOnceRef = useRef(cryOnce)
  useEffect(() => { cryOnceRef.current = cryOnce }, [cryOnce])
  useEffect(() => {
    done.current = onFinished
    cutInRef.current = onCutIn
  }, [onFinished, onCutIn])

  useEffect(() => {
    const el = host.current
    if (!el) return
    let cancelled = false
    let app: Application | null = null
    const playback = createPlayback(log)
    const reduced = reduceFx || prefersReduced()
    const holds = buildHolds(log, presentation, { shortRepeats: cutInShort, reduced })
    let clock = START
    let shown = -1
    let finished = false
    let lastUi = 0
    const cry = createCryGate()
    const cut = (sp: string | undefined) => { if (sp && cry(sp, cryOnceRef.current)) cutInRef.current?.(sp) }
    // Codex #9-5: states and floor warnings in words, read out as the battle reaches them.
    const said = announcements(log, content)
    let nextSay = 0
    let heard: Announcement[] = []
    let flip = false
    const aspect = log.grid.width / log.grid.height
    const fit = () => {
      const box = el.parentElement
      if (!box) return
      const controls = box.querySelector('.battle-controls')?.getBoundingClientRect().height ?? 48
      const style = getComputedStyle(box)
      const inner = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const width = fitWidth({ availableWidth: inner, windowHeight: window.innerHeight, canvasTop: el.getBoundingClientRect().top + window.scrollY, controlsHeight: controls, aspect })
      el.style.width = `${width}px`
    }
    fit()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    if (el.parentElement) observer?.observe(el.parentElement)
    window.addEventListener('resize', fit)
    const destroy = (a: Application) => a.destroy({ removeView: true }, { children: true })
    const start = async () => {
      const a = new Application()
      // Fixed logical size; HiDPI via resolution (N11). CSS scales the canvas to the fitted width.
      await a.init({
        width: LOGICAL_WIDTH, height: Math.round(LOGICAL_WIDTH / aspect), background: 0x161a20, antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: false,
      })
      if (cancelled) {
        destroy(a)
        return
      }
      app = a
      el.appendChild(a.canvas)
      const scene = new BattleScene(a, log, content, presentation)
      scene.render(playback.at(0))
      a.ticker.add(t => {
        if (!paused.current && !finished) {
          const before = clock
          clock = advance(clock, t.deltaMS / 1000, speed.current, holds, log.ticksPerSecond)
          // A hold entered (cut-in), or passed at 4× (toast); React state only on change.
          const h = currentHold(clock, holds)
          const species = (hold: Hold) => log.units[hold.unit]?.species
          if (h && shown !== clock.hold) { shown = clock.hold; setCut({ hold: h, key: clock.hold, toast: false }); cut(species(h)) }
          else if (!h && shown >= 0 && before.holdLeft > 0) {
            shown = -1
            // Codex #9-4: cut short by switching to 4× → the banner becomes the 4× toast.
            if (speed.current >= 4 && clock.hold > before.hold) setCut({ hold: holds[clock.hold - 1]!, key: clock.hold - 1, toast: true })
            else setCut(null)
          }
          else if (!h && clock.hold > before.hold && speed.current >= 4) { const passed = holds[clock.hold - 1]!; setCut({ hold: passed, key: clock.hold - 1, toast: true }); cut(species(passed)) }
        }
        const tick = clock.tick
        scene.render(playback.at(tick))
        while (nextSay < said.length && said[nextSay]!.tick <= tick) heard.push(said[nextSay++]!)
        const now = performance.now()
        if (now - lastUi > 250) {
          lastUi = now
          // At most three lines per update (most urgent first) so 4× does not flood the reader; none dropped.
          const next = nextLines(heard)
          heard = next.rest
          // An invisible mark that alternates, so the same sentence twice is read twice.
          flip = !flip
          const say = next.lines.length ? next.lines.join('. ') + (flip ? '\u200b' : '') : null
          setUi(s => ({ ...s, fps: Math.round(a.ticker.FPS), second: Math.floor(tick / log.ticksPerSecond), ...(say ? { say } : {}) }))
        }
        if (!finished && tick >= playback.duration) {
          finished = true
          setUi(s => ({ ...s, ended: true }))
          done.current()
        }
      })
    }
    void start()
    return () => {
      cancelled = true
      observer?.disconnect()
      window.removeEventListener('resize', fit)
      // Children too (N10); textures stay in the shared Assets cache.
      if (app) destroy(app)
    }
  }, [log, content, cutInShort, reduceFx, presentation])

  return (
    <section className="battle-view" aria-label="전투 재생">
      <div className="battle-stage">
        <div ref={host} className="battle-canvas" data-testid="battle-canvas" />
        {cut && (() => {
          const u = log.units[cut.hold.unit]!
          const m = moveView(cut.hold.move, content)
          const sp = content.species[u.species]
          return (
            <CutIn
              key={cut.key}
              name={sp?.name.ko ?? u.species}
              moveName={m?.name ?? cut.hold.move}
              type={m?.type ?? sp?.types[0] ?? 'normal'}
              side={u.side}
              speed={(cut.toast ? 4 : Math.min(2, ui.speed)) as CutInSpeed}
              seconds={cut.toast ? 0.3 : cut.hold.seconds / ui.speed}
              paused={ui.paused}
              reduced={reduceFx}
              image={presentation.moves[cut.hold.move]?.image ?? artImage(u.species)}
              sprite={sp?.sprites.front ?? ''}
              onDone={() => { if (cut.toast) setCut(null) }}
            />
          )
        })()}
      </div>
      <div className="battle-controls" role="toolbar" aria-label="재생 컨트롤">
        {SPEEDS.map(v => (
          <button key={v} type="button" aria-pressed={ui.speed === v} onClick={() => { speed.current = v; setUi(s => ({ ...s, speed: v })) }}>
            {v}x
          </button>
        ))}
        <button type="button" onClick={() => { paused.current = !paused.current; setUi(s => ({ ...s, paused: paused.current })) }}>
          {ui.paused ? '재생' : '일시정지'}
        </button>
        <button type="button" onClick={() => done.current()}>건너뛰기</button>
        <span className="battle-time">{ui.second}초 / {Math.ceil(log.result.ticks / log.ticksPerSecond)}초</span>
        <label className="fps-toggle">
          <input type="checkbox" checked={ui.showFps} onChange={e => setUi(s => ({ ...s, showFps: e.target.checked }))} /> FPS
        </label>
        {ui.showFps && <span className="fps" data-testid="fps">{ui.fps} fps</span>}
      </div>
      {/* The canvas is invisible to screen readers; announce the outcome (N14). */}
      <p className="sr-only" aria-live="polite" data-testid="battle-announce">{ui.ended ? '' : ui.say}</p>
      <p className="sr-only" aria-live="polite">{ui.ended ? `전투 종료: ${log.result.winner === 'attacker' ? '공격 측' : '방어 측'} 승리` : ''}</p>
    </section>
  )
}
