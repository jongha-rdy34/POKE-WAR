/**
 * Type mark (docs/design/08-playtest-2.md A4, D3; SPEC-delta-playtest3 D6): the official type icon
 * (bundled, Sword/Shield style) with the Korean name as its text; a coloured chip if it cannot load.
 */
import { useState } from 'react'
import type { PokemonType } from '../../content/schema.ts'
import { typeIcon } from '../assets.ts'
import { TYPE_KO } from '../labels.ts'

export function TypeMark({ type, short = false }: { type: PokemonType; short?: boolean }) {
  const [failed, setFailed] = useState(false)
  const src = typeIcon(type)
  if (src && !failed) {
    const h = short ? 14 : 18
    return <img className="type-icon" src={src} alt={TYPE_KO[type]} title={TYPE_KO[type]} height={h} width={Math.round((h * 200) / 44)} onError={() => setFailed(true)} />
  }
  return <span className={`type-chip type-${type}`} title={TYPE_KO[type]}>{short ? TYPE_KO[type].slice(0, 1) : TYPE_KO[type]}</span>
}
