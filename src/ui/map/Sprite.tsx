/**
 * Pokemon sprite with the PokeAPI canvas margin trimmed (the 96 px images keep the pokemon in the
 * middle ~60 %: shown scaled inside a clipped box) and an optional ally / enemy mark (plan-phase7 M7).
 */
import type { ContentPack } from '../../content/load.ts'

interface Props {
  species: string
  content: ContentPack
  size?: number
  side?: 'ally' | 'enemy'
  shiny?: boolean
}

export function Sprite({ species, content, size = 48, side, shiny = false }: Props) {
  const sp = content.species[species]
  if (!sp) return null
  const src = shiny && sp.sprites.frontShiny ? sp.sprites.frontShiny : sp.sprites.front
  return (
    <span className={`sprite${side ? ` sprite-${side}` : ''}`} style={{ width: size, height: size }} title={sp.name.ko}>
      <img src={src} alt={sp.name.ko} width={size * 1.6} height={size * 1.6} loading="lazy" />
      {side && <span className="sprite-mark" aria-hidden="true">{side === 'ally' ? '▲' : '▼'}</span>}
    </span>
  )
}
