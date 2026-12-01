import type { PokemonGender } from '../../core/types.ts'
import { GENDER_LABEL } from '../labels.ts'

export function Gender({ gender }: { gender: PokemonGender }) {
  const g = GENDER_LABEL[gender]
  return <span className={`gender ${gender}`} title={g.name}><span aria-hidden="true">{g.mark}</span><span className="sr-only">{g.name}</span></span>
}
