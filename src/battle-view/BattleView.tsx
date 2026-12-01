import { Application } from 'pixi.js'
import { useEffect, useRef, useState } from 'react'
import type { ContentPack } from '../content/load.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import { BattleScene } from './BattleScene.ts'
import { createPlayback } from './playback.ts'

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
}

/** Replays a BattleLog with PixiJS. Controls: 1x/2x/4x, pause, skip; FPS debug toggle. */
export function BattleView({ log, content, onFinished }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const speed = useRef<number>(1)
  const paused = useRef(false)
  const done = useRef(onFinished)
  const [ui, setUi] = useState({ speed: 1, paused: false, showFps: false, fps: 0, second: 0, ended: false })

  useEffect(() => {
    done.current = onFinished
  }, [onFinished])

  useEffect(() => {
    const el = host.current
    if (!el) return
    let cancelled = false
    let app: Application | null = null
    const playback = createPlayback(log)
    let tick = 0
    let finished = false
    let lastUi = 0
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
      const scene = new BattleScene(a, log, content)
      scene.render(playback.at(0))
      a.ticker.add(t => {
        if (!paused.current && !finished) tick += (t.deltaMS / 1000) * log.ticksPerSecond * speed.current
        scene.render(playback.at(tick))
        const now = performance.now()
        if (now - lastUi > 250) {
          lastUi = now
          setUi(s => ({ ...s, fps: Math.round(a.ticker.FPS), second: Math.floor(tick / log.ticksPerSecond) }))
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
  }, [log, content])

  return (
    <section className="battle-view" aria-label="전투 재생">
      <div ref={host} className="battle-canvas" data-testid="battle-canvas" />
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
      <p className="sr-only" aria-live="polite">{ui.ended ? `전투 종료: ${log.result.winner === 'attacker' ? '공격 측' : '방어 측'} 승리` : ''}</p>
    </section>
  )
}
