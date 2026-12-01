/**
 * PixiJS (v8) battle scene: grid, unit sprites (attacker back / defender front, fallback icon),
 * HP bars and attack effects. It only renders playback frames; it never computes the battle.
 * Pixi v8: https://pixijs.com/8.x/guides/migrations/v8 (async Application.init, Graphics shape-then-fill).
 */
import { Assets, Container, Graphics, Sprite, Text, type Application, type Texture } from 'pixi.js'
import type { ContentPack } from '../content/load.ts'
import { battleMove } from '../content/moves.ts'
import type { BattleLog } from '../systems/battle/types.ts'
import { EffectLayer } from './effects/EffectLayer.ts'
import { TYPE_COLORS } from './effects/kinds.ts'
import type { Frame } from './playback.ts'

interface UnitView {
  root: Container
  body: Container
  hpBar: Graphics
}

export class BattleScene {
  readonly cell: number
  private readonly units: UnitView[] = []
  private readonly effects: EffectLayer
  private readonly trails = new Graphics()
  private readonly app: Application
  private readonly log: BattleLog
  private readonly content: ContentPack

  constructor(app: Application, log: BattleLog, content: ContentPack) {
    this.app = app
    this.log = log
    this.content = content
    this.cell = Math.floor(Math.min(app.screen.width / log.grid.width, app.screen.height / log.grid.height))
    app.stage.addChild(this.drawGrid())
    app.stage.addChild(this.trails)
    const unitLayer = new Container()
    app.stage.addChild(unitLayer)
    for (const u of log.units) {
      const view = this.makeUnit(u.species, u.side === 'attacker', !!u.shiny)
      unitLayer.addChild(view.root)
      this.units.push(view)
    }
    this.effects = new EffectLayer(this.cell, (move: string) => {
      const m = content.moves[move]!
      return { type: m.type, kind: battleMove(m, content) }
    })
    app.stage.addChild(this.effects.root)
  }

  private drawGrid(): Graphics {
    const g = new Graphics()
    const { width, height } = this.log.grid
    const deploy = this.content.balance.battle.grids[this.log.kind]!.deployColumns
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const zone = x < deploy ? 0x22324a : x >= width - deploy ? 0x4a2a2a : 0x2a2f38
        g.rect(x * this.cell + 1, y * this.cell + 1, this.cell - 2, this.cell - 2).fill({ color: zone })
      }
    }
    return g
  }

  private makeUnit(speciesId: string, ally: boolean, shiny: boolean): UnitView {
    const species = this.content.species[speciesId]!
    const root = new Container()
    const body = new Container()
    root.addChild(body)
    // Fallback icon (shown until / unless the sprite loads): type-coloured disc with the first syllable.
    const icon = new Graphics().circle(this.cell / 2, this.cell / 2, this.cell * 0.36).fill({ color: TYPE_COLORS[species.types[0]!] })
    const label = new Text({ text: species.name.ko.slice(0, 1), style: { fill: 0xffffff, fontSize: Math.round(this.cell * 0.3), fontWeight: '700' } })
    label.anchor.set(0.5)
    label.position.set(this.cell / 2, this.cell / 2)
    body.addChild(icon, label)
    const sp = species.sprites
    const front = (shiny && sp.frontShiny) || sp.front
    const url = ally ? ((shiny && sp.backShiny) || sp.back || front) : front
    void this.loadSprite(url).then(tex => {
      if (!tex || body.destroyed) return
      const sprite = new Sprite(tex)
      sprite.width = this.cell
      sprite.height = this.cell
      body.removeChildren()
      body.addChild(sprite)
    })
    const hpBar = new Graphics()
    root.addChild(hpBar)
    return { root, body, hpBar }
  }

  private async loadSprite(url: string): Promise<Texture | null> {
    try {
      const tex = await Assets.load<Texture>(url)
      tex.source.scaleMode = 'nearest'
      return tex
    } catch {
      return null // offline or moved: keep the fallback icon (plan risk table)
    }
  }

  render(frame: Frame): void {
    this.trails.clear()
    frame.units.forEach((u, i) => {
      if (u.dashing && u.trailFrom) {
        // Speed streak behind a dashing unit (Volt Tackle).
        const half = this.cell / 2
        this.trails.moveTo(u.trailFrom.x * this.cell + half, u.trailFrom.y * this.cell + half)
          .lineTo(u.x * this.cell + half, u.y * this.cell + half)
          .stroke({ color: 0xffe14d, width: Math.max(3, this.cell * 0.18), alpha: 0.7 })
      }
      const v = this.units[i]!
      v.root.visible = u.visible
      v.root.alpha = u.fainting ? 0.4 : 1
      v.root.position.set(u.x * this.cell, u.y * this.cell)
      const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 0
      const w = this.cell - 8
      v.hpBar.clear()
      v.hpBar.rect(4, 2, w, 5).fill({ color: 0x000000, alpha: 0.6 })
      v.hpBar.rect(4, 2, w * ratio, 5).fill({ color: ratio > 0.5 ? 0x4cd964 : ratio > 0.2 ? 0xffcc00 : 0xff3b30 })
    })
    this.effects.render(frame.effects)
  }

  get ticker() {
    return this.app.ticker
  }
}
