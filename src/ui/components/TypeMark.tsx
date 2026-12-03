/** Type mark (docs/design/08-playtest-2.md A4, D3): a coloured chip with the Korean type name. */
import type { PokemonType } from '../../content/schema.ts'
import { TYPE_KO } from '../labels.ts'

export function TypeMark({ type, short = false }: { type: PokemonType; short?: boolean }) {
  return <span className={`type-chip type-${type}`} title={TYPE_KO[type]}>{short ? TYPE_KO[type].slice(0, 1) : TYPE_KO[type]}</span>
}
