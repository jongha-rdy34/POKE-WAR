/**
 * Attack effects (self-made, T21): strike / projectile / burst families, coloured and shaped per type,
 * drawn from the pure particle model under a global particle cap.
 */
import { Container, Graphics } from 'pixi.js'
import type { BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'
import type { EffectFrame } from '../playback.ts'
import { effectKind, TYPE_COLORS, TYPE_SHAPES } from './kinds.ts'
import { particlesFor, perEffectBudget, type Particle } from './particles.ts'

export type MoveInfo = (move: string) => { type: PokemonType; kind: Pick<BattleMove, 'range' | 'area'> }

export function drawParticle(g: Graphics, p: Particle, color: number): void {
  const s = Math.max(1, p.size)
  switch (p.shape) {
    case 'orb':
      g.circle(p.x, p.y, s).fill({ color, alpha: p.alpha })
      break
    case 'bolt':
      g.moveTo(p.x - s, p.y - s).lineTo(p.x, p.y).lineTo(p.x - s * 0.3, p.y + s * 0.2).lineTo(p.x + s, p.y + s).stroke({ color, width: Math.max(2, s * 0.5), alpha: p.alpha })
      break
    case 'leaf':
      g.ellipse(p.x, p.y, s * 1.4, s * 0.6).fill({ color, alpha: p.alpha })
      break
    case 'shard':
      g.regularPoly(p.x, p.y, s * 1.2, 3, p.rotation).fill({ color, alpha: p.alpha })
      break
    case 'wave': {
      // Start the sub-path at the arc's first point, otherwise Pixi joins it to the previous pen position.
      const r = s * 1.5
      g.moveTo(p.x + Math.cos(p.rotation) * r, p.y + Math.sin(p.rotation) * r)
        .arc(p.x, p.y, r, p.rotation, p.rotation + Math.PI * 0.8)
        .stroke({ color, width: Math.max(2, s * 0.6), alpha: p.alpha })
      break
    }
      break
    case 'star':
      g.star(p.x, p.y, 5, s * 1.3, s * 0.55, p.rotation).fill({ color, alpha: p.alpha })
      break
  }
}

export class EffectLayer {
  readonly root = new Container()
  private readonly g = new Graphics()
  private readonly cell: number
  private readonly info: MoveInfo

  constructor(cell: number, info: MoveInfo) {
    this.cell = cell
    this.info = info
    this.root.addChild(this.g)
  }

  render(effects: EffectFrame[]): void {
    this.g.clear()
    const budget = perEffectBudget(effects.length)
    effects.forEach((e, i) => {
      const { type, kind } = this.info(e.move)
      const color = TYPE_COLORS[type]
      const k = effectKind(kind)
      if (k === 'projectile') {
        // Faint beam under the orb so long-range attacks read clearly.
        const c = this.cell
        this.g.moveTo((e.from.x + 0.5) * c, (e.from.y + 0.5) * c)
          .lineTo((e.from.x + 0.5 + (e.to.x - e.from.x) * e.progress) * c, (e.from.y + 0.5 + (e.to.y - e.from.y) * e.progress) * c)
          .stroke({ color, width: 2, alpha: 0.35 })
      }
      for (const p of particlesFor({ kind: k, shape: TYPE_SHAPES[type], from: e.from, to: e.to, progress: e.progress, cell: this.cell, seed: e.unit * 31 + i }, budget)) {
        drawParticle(this.g, p, color)
      }
    })
  }
}
