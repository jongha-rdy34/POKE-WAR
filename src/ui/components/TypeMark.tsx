/**
 * Type mark (docs/design/08-playtest-2.md A4; SPEC-delta-playtest3 D6; playtest-4 U2): the official
 * type symbol only — the left square of the bundled Sword/Shield icon, without its English word —
 * named by its Korean type for screen readers and as a tooltip. A coloured chip if it cannot load.
 */
import { useState } from 'react'
import type { PokemonType } from '../../content/schema.ts'
import { typeIcon } from '../assets.ts'
import { TYPE_KO } from '../labels.ts'

export function TypeMark({ type, size = 18 }: { type: PokemonType; size?: number; short?: boolean }) {
  const [failed, setFailed] = useState(false)
  const src = typeIcon(type)
  if (src && !failed) {
    return (
      <span className="type-icon" role="img" aria-label={TYPE_KO[type]} title={TYPE_KO[type]} style={{ width: size, height: size }}>
        <img src={src} alt="" height={size} width={Math.round((size * 200) / 44)} onError={() => setFailed(true)} />
      </span>
    )
  }
  return <span className={`type-chip type-${type}`} title={TYPE_KO[type]}>{TYPE_KO[type].slice(0, 1)}</span>
}

/** A species' types: one icon per row (two types → two rows, U2), or side by side with `row` (encounters, playtest-5 I3). */
export function TypeMarks({ types, size = 18, row = false }: { types: readonly PokemonType[]; size?: number; row?: boolean }) {
  return <span className={`type-marks${row ? ' row' : ''}`}>{types.map(t => <TypeMark key={t} type={t} size={size} />)}</span>
}
