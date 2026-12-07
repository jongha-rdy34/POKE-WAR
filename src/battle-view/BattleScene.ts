/**
 * PixiJS (v8) battle scene: grid, unit sprites (attacker back / defender front, fallback icon),
 * HP bars and attack effects. It only renders playback frames; it never computes the battle.
 * Pixi v8: https://pixijs.com/8.x/guides/migrations/v8 (async Application.init, Graphics shape-then-fill).
 */
import { Assets, Container, Graphics, Sprite, Text, type Application, type Texture } from 'pixi.js'
import type { ContentPack } from '../content/load.ts'
import { moveView } from '../content/moves.ts'
import type { BattleLog, StatusKind } from '../systems/battle/types.ts'
import { EffectLayer } from './effects/EffectLayer.ts'
import { TYPE_COLORS } from './effects/kinds.ts'
import { CAPTION_TEXT, type Frame } from './playback.ts'
import type { Presentation } from './timeline.ts'

/** State icons over a unit (phase 12 L5). */
const STATUS_ICON: Record<StatusKind, string> = { stun: '💫', buff: '⬆️', debuff: '⬇️', taunt: '❗', vanish: '', invulnerable: '🛡️' }

interface UnitView {
  root: Container
  body: Container
  hpBar: Graphics
  states: Text
}

export class BattleScene {
  readonly cell: number
  private readonly units: UnitView[] = []
  private readonly effects: EffectLayer
  private readonly trails = new Graphics()
  /** Floor markers under the units: move areas, coming blasts, held beams (phase 12 L5). */
  private readonly marks = new Graphics()
  private readonly boostOf: number[]
  private readonly captionLayer = new Container()
  private readonly captionPool: Text[] = []
  private readonly app: Application
  private readonly log: BattleLog
  private readonly content: ContentPack

  constructor(app: Application, log: BattleLog, content: ContentPack, presentation: Presentation = { tiers: {}, moves: {} }) {
    this.app = app
    this.log = log
    this.content = content
    this.cell = Math.floor(Math.min(app.screen.width / log.grid.width, app.screen.height / log.grid.height))
    this.boostOf = log.units.map(u => (presentation.tiers[u.species] === 'box' ? 2 : presentation.tiers[u.species] === 'legend' ? 1.5 : 1))
    app.stage.addChild(this.drawGrid())
    app.stage.addChild(this.marks)
    app.stage.addChild(this.trails)
    const unitLayer = new Container()
    app.stage.addChild(unitLayer)
    for (const u of log.units) {
      const view = this.makeUnit(u.species, u.side === 'attacker', !!u.shiny)
      unitLayer.addChild(view.root)
      this.units.push(view)
    }
    this.effects = new EffectLayer(this.cell, (move: string) => {
      const m = moveView(move, content)
      return m ? { type: m.type, kind: m.battle } : { type: 'normal', kind: { range: 1, area: false } }
    })
    app.stage.addChild(this.effects.root)
    app.stage.addChild(this.captionLayer)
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
    // Ally / enemy mark (plan-phase7 M7): a coloured base under the unit (blue ally, red enemy).
    const base = new Graphics().ellipse(this.cell / 2, this.cell * 0.84, this.cell * 0.36, this.cell * 0.12)
      .fill({ color: ally ? 0x2b7bbd : 0xd32f2f, alpha: 0.55 })
    const body = new Container()
    root.addChild(base, body)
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
      // The 96 px PokeAPI sprites keep the pokemon in the middle ~60 %: draw them 1.5× and centred (trim).
      const sprite = new Sprite(tex)
      sprite.width = this.cell * 1.5
      sprite.height = this.cell * 1.5
      sprite.position.set(-this.cell * 0.25, -this.cell * 0.3)
      body.removeChildren()
      body.addChild(sprite)
    })
    const hpBar = new Graphics()
    const states = new Text({ text: '', style: { fontSize: Math.max(10, Math.round(this.cell * 0.22)) } })
    states.anchor.set(1, 0)
    states.position.set(this.cell - 2, 8)
    root.addChild(hpBar, states)
    return { root, body, hpBar, states }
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
    this.renderMarks(frame)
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
      v.root.alpha = u.fainting ? 0.4 : u.statuses.includes('vanish') ? 0.2 : 1
      const icons = u.statuses.map(k => STATUS_ICON[k]).join('')
      if (v.states.text !== icons) v.states.text = icons
      v.root.position.set(u.x * this.cell, u.y * this.cell)
      const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 0
      const w = this.cell - 8
      v.hpBar.clear()
      v.hpBar.rect(4, 2, w, 5).fill({ color: 0x000000, alpha: 0.6 })
      v.hpBar.rect(4, 2, w * ratio, 5).fill({ color: ratio > 0.5 ? 0x4cd964 : ratio > 0.2 ? 0xffcc00 : 0xff3b30 })
    })
    this.effects.render(frame.effects, unit => this.boostOf[unit] ?? 1)
    this.renderCaptions(frame)
  }

  /** Move areas in the move's colour, coming blasts blinking red, held beams solid (phase 12 L5). */
  private renderMarks(frame: Frame): void {
    this.marks.clear()
    const c = this.cell
    for (const m of frame.marks) {
      const type = moveView(m.move, this.content)?.type ?? 'normal'
      const color = m.kind === 'warn' ? 0xff3b30 : TYPE_COLORS[type]
      const alpha = m.kind === 'warn' ? 0.2 + 0.25 * Math.abs(Math.sin(m.progress * Math.PI * 4)) : m.kind === 'channel' ? 0.35 : 0.4 * (1 - m.progress)
      for (const cell of m.cells) {
        this.marks.rect(cell.x * c + 2, cell.y * c + 2, c - 4, c - 4).fill({ color, alpha })
        if (m.kind === 'warn') this.marks.rect(cell.x * c + 2, cell.y * c + 2, c - 4, c - 4).stroke({ color, width: 2, alpha: 0.8 })
      }
    }
  }

  /** Type-matchup captions float up over the target and fade (C5). Text objects are pooled. */
  private renderCaptions(frame: Frame): void {
    frame.captions.forEach((c, i) => {
      let t = this.captionPool[i]
      if (!t) {
        t = new Text({ text: '', style: { fill: 0xffffff, fontSize: Math.max(11, Math.round(this.cell * 0.2)), fontWeight: '700', stroke: { color: 0x000000, width: 3 } } })
        t.anchor.set(0.5, 1)
        this.captionPool.push(t)
        this.captionLayer.addChild(t)
      }
      const u = frame.units[c.unit]!
      t.text = CAPTION_TEXT[c.kind]
      t.style.fill = c.kind === 'super' ? 0xffd34d : c.kind === 'immune' || c.kind === 'miss' ? 0xc8ccd4 : 0x9fc2ff
      t.visible = true
      t.alpha = 1 - c.progress * 0.8
      t.position.set(u.x * this.cell + this.cell / 2, u.y * this.cell - c.progress * this.cell * 0.4 + 4)
    })
    for (let i = frame.captions.length; i < this.captionPool.length; i++) this.captionPool[i]!.visible = false
  }

  get ticker() {
    return this.app.ticker
  }
}
