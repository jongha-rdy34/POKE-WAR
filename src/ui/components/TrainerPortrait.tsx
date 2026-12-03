/** Trainer / leader picture (playtest-2 F4) with the self-drawn emblem as fallback. */
import { useState } from 'react'
import { trainerImage } from '../assets.ts'

export function TrainerPortrait({ name, size = 80 }: { name: string; size?: number }) {
  const url = trainerImage(name)
  const [failed, setFailed] = useState(false)
  if (url && !failed) return <img className="trainer-portrait" src={url} alt={name} width={size} height={size} onError={() => setFailed(true)} />
  return <span className="trainer-portrait emblem" style={{ width: size, height: size, fontSize: size * 0.4 }} role="img" aria-label={name}>{name.slice(0, 1)}</span>
}
