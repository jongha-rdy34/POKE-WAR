/**
 * Super-legend cut-in (phase 12 L1, design 10 A-2/A-3): a slanted banner across the battle with the
 * pokemon's artwork, the move name and its type colours. CSS transforms and opacity only; React
 * renders it once and the CSS animation runs it (no per-frame state).
 *  - 1× 1.0 s, 2× 0.5 s (same curve compressed), 4× no banner: a 0.3 s move-name toast.
 *  - Paused with the battle (animation-play-state), resumed where it stopped.
 *  - Reduced motion: a 0.4 s fade, no slide, flash or speed lines.
 * `onDone` fires when the outer animation ends, so pausing never cuts it short.
 */
import { useState, type AnimationEvent, type CSSProperties } from 'react'
import type { PokemonType } from '../content/schema.ts'
import { TYPE_COLORS } from './effects/kinds.ts'

export type CutInSpeed = 1 | 2 | 4

export interface CutInProps {
  name: string
  moveName: string
  type: PokemonType
  /** Attacker (left, banner from the left) or defender (right, mirrored). */
  side: 'attacker' | 'defender'
  speed: CutInSpeed
  paused?: boolean
  /** The setting "강한 연출 줄이기" (same as reduced motion): a 0.4 s fade. */
  reduced?: boolean
  /** Length in real seconds, overriding the speed default (short repeats, 0.4 s). */
  seconds?: number
  /** Official artwork, else the battle sprite. */
  image: string | null
  sprite: string
  onDone: () => void
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`
/** Darker shade for the gradient's first stop. */
const shade = (n: number, k: number) => hex(((((n >> 16) & 255) * k) << 16) | ((((n >> 8) & 255) * k) << 8) | ((n & 255) * k))

/** Banner length per speed in seconds (4× shows only the toast). */
export const CUT_IN_SECONDS: Record<CutInSpeed, number> = { 1: 1.0, 2: 0.5, 4: 0.3 }

export function CutIn({ name, moveName, type, side, speed, paused = false, reduced = false, seconds, image, sprite, onDone }: CutInProps) {
  const [broken, setBroken] = useState(false)
  const c = TYPE_COLORS[type]
  const style = {
    '--dur': `${seconds ?? CUT_IN_SECONDS[speed]}s`,
    '--c1': shade(c, 0.45),
    '--c2': hex(c),
    '--c3': shade(c, 0.75),
  } as CSSProperties
  const end = (e: AnimationEvent) => { if (e.target === e.currentTarget) onDone() }
  if (speed === 4) {
    return (
      <div className={`cutin-toast side-${side}${paused ? ' paused' : ''}`} style={style} role="status" onAnimationEnd={end}>
        {moveName} <small>{name}</small>
      </div>
    )
  }
  return (
    <div className={`cutin side-${side}${paused ? ' paused' : ''}${reduced ? ' reduced' : ''}`} style={style} role="status" aria-label={`${name}의 ${moveName}`} onAnimationEnd={end}>
      <div className="cutin-dim" aria-hidden="true" />
      <div className="cutin-band" aria-hidden="true">
        <div className="cutin-lines" />
        <img className="cutin-art" src={!broken && image ? image : sprite} alt="" onError={() => setBroken(true)} />
        <div className="cutin-text">
          <span className="cutin-move">{moveName}</span>
          <span className="cutin-name">{name}</span>
        </div>
      </div>
      <div className="cutin-flash" aria-hidden="true" />
    </div>
  )
}
