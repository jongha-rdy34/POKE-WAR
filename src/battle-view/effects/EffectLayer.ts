/** Attack effects layer. T20: simple type-coloured line/ring; T21 replaces it with per-kind particles. */
import { Container, Graphics } from 'pixi.js'
import type { BattleMove } from '../../content/moves.ts'
import type { PokemonType } from '../../content/schema.ts'
import type { EffectFrame } from '../playback.ts'
import { effectKind, TYPE_COLORS } from './kinds.ts'

export type MoveInfo = (move: string) => { type: PokemonType; kind: Pick<BattleMove, 'range' | 'area'> }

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
    const c = this.cell
    this.g.clear()
    for (const e of effects) {
      const { type, kind } = this.info(e.move)
      const color = TYPE_COLORS[type]
      const fx = (e.from.x + 0.5) * c
      const fy = (e.from.y + 0.5) * c
      const tx = (e.to.x + 0.5) * c
      const ty = (e.to.y + 0.5) * c
      switch (effectKind(kind)) {
        case 'strike':
          this.g.circle(tx, ty, c * 0.3 * (1 - e.progress)).fill({ color, alpha: 0.8 })
          break
        case 'projectile':
          this.g.circle(fx + (tx - fx) * e.progress, fy + (ty - fy) * e.progress, c * 0.15).fill({ color })
          break
        case 'burst':
          this.g.circle(tx, ty, c * (0.3 + 1.2 * e.progress)).stroke({ color, width: 4, alpha: 1 - e.progress })
          break
      }
    }
  }
}
