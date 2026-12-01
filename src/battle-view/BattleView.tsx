import { Application } from 'pixi.js'
import { useEffect, useRef, useState } from 'react'
import type { ContentPack } from '../content/load.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import { BattleScene } from './BattleScene.ts'
import { createPlayback } from './playback.ts'

const SPEEDS = [1, 2, 4] as const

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
  const [ui, setUi] = useState({ speed: 1, paused: false, showFps: false, fps: 0, second: 0 })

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
    const start = async () => {
      const a = new Application()
      const width = Math.min(el.clientWidth || 720, 960)
      await a.init({ width, height: Math.round((width * log.grid.height) / log.grid.width), background: 0x161a20, antialias: true })
      if (cancelled) {
        a.destroy(true)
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
          done.current()
        }
      })
    }
    void start()
    return () => {
      cancelled = true
      app?.destroy(true)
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
    </section>
  )
}
