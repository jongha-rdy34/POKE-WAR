import { Application, Graphics, Text } from 'pixi.js'
import { useEffect, useRef } from 'react'
import { TYPES } from '../content/schema.ts'
import { drawParticle } from './effects/EffectLayer.ts'
import { TYPE_COLORS, TYPE_SHAPES, type EffectKind } from './effects/kinds.ts'
import { particlesFor } from './effects/particles.ts'

const KINDS: EffectKind[] = ['strike', 'projectile', 'burst']
const CELL = 40

/** Debug screen (?debug=effects): 18 types × 3 families, animated. */
export function EffectGallery() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    let cancelled = false
    let app: Application | null = null
    void (async () => {
      const a = new Application()
      await a.init({ width: 3 * 4 * CELL + 120, height: TYPES.length * 2 * CELL + 40, background: 0x161a20, antialias: true })
      if (cancelled) {
        a.destroy(true)
        return
      }
      app = a
      el.appendChild(a.canvas)
      const g = new Graphics()
      a.stage.addChild(g)
      KINDS.forEach((k, ci) => {
        const t = new Text({ text: k, style: { fill: 0xe7eaf0, fontSize: 14 } })
        t.anchor.set(0.5, 0)
        t.position.set(120 + ci * 4 * CELL + 2 * CELL, 8)
        a.stage.addChild(t)
      })
      TYPES.forEach((type, ri) => {
        const t = new Text({ text: type, style: { fill: TYPE_COLORS[type], fontSize: 14 } })
        t.position.set(8, 40 + ri * 2 * CELL + CELL / 2)
        a.stage.addChild(t)
      })
      let time = 0
      a.ticker.add(tk => {
        time += tk.deltaMS / 1000
        const progress = (time % 1.2) / 1.2
        g.clear()
        TYPES.forEach((type, ri) => {
          KINDS.forEach((kind, ci) => {
            const ox = 120 / CELL + ci * 4
            const oy = 40 / CELL + ri * 2
            const ps = particlesFor({ kind, shape: TYPE_SHAPES[type], from: { x: ox, y: oy + 0.5 }, to: { x: ox + 2.5, y: oy + 0.5 }, progress, cell: CELL, seed: ri * 3 + ci }, 30)
            for (const p of ps) drawParticle(g, p, TYPE_COLORS[type])
          })
        })
      })
    })()
    return () => {
      cancelled = true
      app?.destroy(true)
    }
  }, [])
  return (
    <section aria-label="이펙트 갤러리">
      <p>이펙트 갤러리: 18타입 × 근접(strike)·투사체(projectile)·범위(burst)</p>
      <div ref={host} data-testid="effect-gallery" />
    </section>
  )
}
