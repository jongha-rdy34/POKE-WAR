import { useId, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { NewGameOptions } from '../../core/create-game.ts'
import type { GameLength, Gender } from '../../core/types.ts'

interface Props {
  content: ContentPack
  onStart: (options: NewGameOptions) => void
}

/** Seed source at the UI boundary only; the core stays deterministic from here on. */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!
}

const LENGTHS: { value: GameLength; label: string }[] = [
  { value: 24, label: '짧은 판 (24개월)' },
  { value: 36, label: '표준 (36개월)' },
  { value: 'unlimited', label: '긴 판 (무제한)' },
]

function Choice<T extends string | number>(props: {
  legend: string
  name: string
  options: { value: T; label: string; hint?: string }[]
  value: T | null
  onChange: (v: T) => void
}) {
  return (
    <fieldset className="choice">
      <legend>{props.legend}</legend>
      {props.options.map(o => (
        <label key={String(o.value)} className="choice-item">
          <input type="radio" name={props.name} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
          <span>{o.label}</span>
          {o.hint && <small>{o.hint}</small>}
        </label>
      ))}
    </fieldset>
  )
}

export function NewGame({ content, onStart }: Props) {
  const id = useId()
  const [region, setRegion] = useState<string | null>(null)
  const [trainerId, setTrainerId] = useState<string | null>(null)
  const [gender, setGender] = useState<Gender>('male')
  const [length, setLength] = useState<GameLength>(36)
  const [starter, setStarter] = useState<string | null>(null)
  const [seed, setSeed] = useState(randomSeed)

  const trainers = content.trainers.filter(t => t.region === region)
  const speciesName = (sid: string) => content.species[sid]?.name.ko ?? sid
  const trainer = trainers.find(t => t.id === trainerId)

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>새 게임</h2>
      <Choice
        legend="1. 지역"
        name={`${id}-region`}
        value={region}
        onChange={v => { setRegion(v); setTrainerId(null); setStarter(null) }}
        options={content.regions.map(r => ({ value: r.id, label: r.name, hint: r.trait.name }))}
      />
      {region && (
        <Choice
          legend="2. 트레이너"
          name={`${id}-trainer`}
          value={trainerId}
          onChange={v => { setTrainerId(v); setStarter(null) }}
          options={trainers.map(t => ({ value: t.id, label: t.names ? `${t.names.male} | ${t.names.female}` : t.name, hint: t.ability.name }))}
        />
      )}
      {trainer?.names && (
        <Choice
          legend="3. 주인공 (스프라이트만 다름)"
          name={`${id}-gender`}
          value={gender}
          onChange={setGender}
          options={[{ value: 'male', label: trainer.names.male }, { value: 'female', label: trainer.names.female }]}
        />
      )}
      {trainer && trainer.starters.choice.length > 0 && (
        <Choice
          legend={`스타팅 포켓몬${trainer.starters.fixed.length ? ` (함께: ${trainer.starters.fixed.map(speciesName).join(', ')})` : ''}`}
          name={`${id}-starter`}
          value={starter}
          onChange={setStarter}
          options={trainer.starters.choice.map(sp => ({ value: sp, label: speciesName(sp) }))}
        />
      )}
      {trainer && (trainer.starters.choice.length === 0 || starter) && (
        <>
          {trainer.starters.choice.length === 0 && <p>시작 포켓몬: {trainer.starters.fixed.map(speciesName).join(', ')}</p>}
          <Choice legend="판 길이" name={`${id}-length`} value={length} onChange={setLength} options={LENGTHS} />
          <label className="seed">
            시드 <input type="number" value={seed} onChange={e => setSeed(Number(e.target.value) >>> 0)} />
          </label>
          <button
            type="button"
            className="primary"
            onClick={() => onStart({ seed, playerRegion: region!, playerTrainer: trainer.id, gender: trainer.names ? gender : 'male', length, ...(starter ? { starterChoice: starter } : {}) })}
          >
            게임 시작
          </button>
        </>
      )}
    </section>
  )
}
