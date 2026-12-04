import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import type { ContentPack } from '../../content/load.ts'
import type { NewGameOptions } from '../../core/create-game.ts'
import type { Difficulty, GameLength, Gender } from '../../core/types.ts'
import type { SaveSummary, SlotId } from '../../persistence/saves.ts'
import { regionLegends, regionMapImage, trainerImage } from '../assets.ts'
import { TrainerPortrait } from '../components/TrainerPortrait.tsx'
import { Sprite } from '../map/Sprite.tsx'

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

const trainerLabel = (t: { name: string; names?: { male: string; female: string } | undefined }) => (t.names ? `${t.names.male} | ${t.names.female}` : t.name)

/** Seed source at the UI boundary only; the core stays deterministic from here on. */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!
}

const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: '이지 (AI 성장 느림)' },
  { value: 'normal', label: '노말' },
  { value: 'hard', label: '하드 (AI 성장 빠름)' },
]

const LENGTHS: { value: GameLength; label: string }[] = [
  { value: 24, label: '짧은 판 (24개월)' },
  { value: 36, label: '표준 (36개월)' },
  { value: 'unlimited', label: '긴 판 (무제한)' },
]

/** Big selectable cards (radio inputs underneath for keyboard and screen readers; plan-phase7 M7). */
function CardChoice<T extends string>(props: {
  legend: string
  name: string
  options: { value: T; label: string; hint?: string; art?: ReactNode; style?: CSSProperties }[]
  value: T | null
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <fieldset className={`card-choice ${props.className ?? ''}`}>
      <legend>{props.legend}</legend>
      <div className="card-choice-grid">
        {props.options.map((o, i) => (
          <label key={o.value} className={`choice-card${props.value === o.value ? ' picked' : ''}`} style={{ '--i': i, ...o.style } as CSSProperties}>
            <input type="radio" name={props.name} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
            {o.art}
            <span className="choice-label">{o.label}</span>
            {o.hint && <small>{o.hint}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** playtest-5 T2: the region's map as the card background with its super legends moving on it. */
/** The super legends on each region card (playtest-5 T2). */
const REGION_LEGENDS: Record<string, string[]> = { kanto: ['mewtwo'], johto: ['ho-oh', 'lugia'], hoenn: ['groudon', 'kyogre', 'rayquaza'] }

/** Codex #8-5: the animated GIF when bundled and loading, else the species' still sprite. */
function LegendSprite({ species, gif, still, i }: { species: string; gif: string | null; still: string; i: number }) {
  const [failed, setFailed] = useState(false)
  const src = gif && !failed ? gif : still
  return <img className={`legend-sprite${src === still ? ' still' : ''}`} data-species={species} src={src} alt="" style={{ '--i': i } as CSSProperties} onError={() => setFailed(true)} />
}

function RegionHero({ content, region }: { content: ContentPack; region: string }) {
  const map = regionMapImage(region)
  const gifs = new Map(regionLegends(region).map(l => [l.species, l.url]))
  return (
    <span className="region-hero" style={map ? { backgroundImage: `url(${map})` } : undefined} aria-hidden="true">
      {(REGION_LEGENDS[region] ?? []).filter(sp => content.species[sp]).map((sp, i) => (
        <LegendSprite key={sp} species={sp} gif={gifs.get(sp) ?? null} still={content.species[sp]!.sprites.front} i={i} />
      ))}
    </span>
  )
}

/** Trainer card art (SPEC-delta-playtest3 D6): both bundled pictures (male / female), else the emblem. */
function TrainerArt({ names, villain }: { names: string[]; villain: boolean }) {
  const pics = names.filter(n => trainerImage(n))
  if (pics.length) return <span className="trainer-art">{pics.map(n => <TrainerPortrait key={n} name={n} size={72} />)}</span>
  return <Emblem name={names[0]!} villain={villain} />
}

/** Self-drawn trainer emblem (no picture): the trainer's initial on a role-coloured badge. */
function Emblem({ name, villain }: { name: string; villain: boolean }) {
  return (
    <svg className="emblem" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill={villain ? '#3b2f4a' : '#c0392b'} stroke="#1d2330" strokeWidth="3" />
      <path d="M6 32 h52" stroke="#fff" strokeWidth="4" />
      <circle cx="32" cy="32" r="9" fill="#fff" stroke="#1d2330" strokeWidth="3" />
      <text x="32" y="22" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">{name.slice(0, 1)}</text>
    </svg>
  )
}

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
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [starter, setStarter] = useState<string | null>(null)
  const [seed, setSeed] = useState(randomSeed)

  const trainers = content.trainers.filter(t => t.region === region)
  const speciesName = (sid: string) => content.species[sid]?.name.ko ?? sid
  const trainer = trainers.find(t => t.id === trainerId)

  return (
    <section aria-labelledby={`${id}-title`}>
      {saves && onContinue && onDelete && onImport && <Continue content={content} saves={saves} onContinue={onContinue} onDelete={onDelete} onImport={onImport} />}
      <h2 id={`${id}-title`}>새 게임</h2>
      <CardChoice
        legend="1. 지역"
        name={`${id}-region`}
        className="regions-pick"
        value={region}
        onChange={v => { setRegion(v); setTrainerId(null); setStarter(null) }}
        options={content.regions.map(r => ({ value: r.id, label: r.name, hint: `${r.trait.name} — ${r.trait.description}`, art: <RegionHero content={content} region={r.id} /> }))}
      />
      {region && (
        // playtest-5 T3: the region's trainers deal in as cards, each with its ability.
        // T4: once one is chosen, only its card stays, on the left; starter and difficulty go on the right.
        <div className={trainer ? 'setup' : undefined}>
          <div className={trainer ? 'picked-trainer' : undefined}>
            <CardChoice
              key={region}
              legend="2. 트레이너"
              name={`${id}-trainer`}
              className={`trainers-pick${trainer ? ' only-picked' : ''}`}
              value={trainerId}
              onChange={v => { setTrainerId(v); setStarter(null) }}
              options={trainers.map(t => ({ value: t.id, label: trainerLabel(t), hint: `${t.ability.name}: ${t.ability.description}`, art: <TrainerArt names={t.names ? [t.names.male, t.names.female] : [t.name]} villain={t.role === 'villain'} /> }))}
            />
            {trainer && <button type="button" className="small" onClick={() => { setTrainerId(null); setStarter(null) }}>트레이너 다시 고르기</button>}
          </div>
          {trainer && (
          <div className="setup-options">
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
        <CardChoice
          legend={`스타팅 포켓몬${trainer.starters.fixed.length ? ` (함께: ${trainer.starters.fixed.map(speciesName).join(', ')})` : ''}`}
          name={`${id}-starter`}
          className="starters-pick"
          value={starter}
          onChange={setStarter}
          options={trainer.starters.choice.map(sp => ({ value: sp, label: speciesName(sp), art: <Sprite species={sp} content={content} size={72} /> }))}
        />
      )}
      {trainer && (trainer.starters.choice.length === 0 || starter) && (
        <>
          {trainer.starters.choice.length === 0 && (
            <p className="fixed-starters">시작 포켓몬: {trainer.starters.fixed.map(sp => <span key={sp}><Sprite species={sp} content={content} size={56} /> {speciesName(sp)}</span>)}</p>
          )}
          <Choice legend="판 길이" name={`${id}-length`} value={length} onChange={setLength} options={LENGTHS} />
          <Choice legend="난이도" name={`${id}-difficulty`} value={difficulty} onChange={setDifficulty} options={DIFFICULTIES} />
          <label className="seed">
            시드 <input type="number" value={seed} onChange={e => setSeed(Number(e.target.value) >>> 0)} />
          </label>
          <button
            type="button"
            className="primary"
            onClick={() => onStart({ seed, playerRegion: region!, playerTrainer: trainer.id, gender: trainer.names ? gender : 'male', length, difficulty, ...(starter ? { starterChoice: starter } : {}) })}
          >
            게임 시작
          </button>
        </>
      )}
          </div>
          )}
        </div>
      )}
    </section>
  )
}
