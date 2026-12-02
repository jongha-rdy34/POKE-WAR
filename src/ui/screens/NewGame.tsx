import { useId, useState } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { NewGameOptions } from '../../core/create-game.ts'
import type { GameLength, Gender } from '../../core/types.ts'
import type { SaveSummary, SlotId } from '../../persistence/saves.ts'

interface Props {
  content: ContentPack
  onStart: (options: NewGameOptions) => void
  /** Saved games (S1): continue or delete; import a save file (S2). */
  saves?: readonly SaveSummary[]
  onContinue?: (slot: SlotId) => void
  onDelete?: (slot: SlotId) => void
  onImport?: (file: File) => void
}

function Continue({ content, saves, onContinue, onDelete, onImport }: Required<Pick<Props, 'saves' | 'onContinue' | 'onDelete' | 'onImport'>> & { content: ContentPack }) {
  const trainer = (id: string) => content.trainers.find(t => t.id === id)
  const region = (id: string) => content.regions.find(r => r.id === id)?.name ?? id
  return (
    <section className="panel continue" aria-labelledby="continue-title">
      <h3 id="continue-title">이어하기</h3>
      {saves.length === 0 ? <p>저장된 게임이 없습니다.</p> : (
        <ul className="save-slots">
          {saves.map(sv => (
            <li key={sv.slot}>
              <strong>슬롯 {sv.slot}</strong> {region(sv.region)} · {trainer(sv.trainerId)?.name ?? sv.trainerId} · {sv.year}년 차 {sv.month}월{sv.ended ? ' · 종료됨' : ''}
              <small> ({new Date(sv.savedAt).toLocaleString('ko-KR')})</small>{' '}
              <button type="button" className="primary small" onClick={() => onContinue(sv.slot)}>이어하기</button>{' '}
              <button type="button" className="small" aria-label={`슬롯 ${sv.slot} 삭제`} onClick={() => { if (window.confirm(`슬롯 ${sv.slot}의 저장을 지울까요?`)) onDelete(sv.slot) }}>삭제</button>
            </li>
          ))}
        </ul>
      )}
      <label className="import">
        세이브 파일 불러오기 <input type="file" accept="application/json,.json" onChange={e => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = '' }} />
      </label>
    </section>
  )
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

export function NewGame({ content, onStart, saves, onContinue, onDelete, onImport }: Props) {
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
      {saves && onContinue && onDelete && onImport && <Continue content={content} saves={saves} onContinue={onContinue} onDelete={onDelete} onImport={onImport} />}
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
