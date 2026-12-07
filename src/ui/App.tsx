import { RewardChoice } from './modals/RewardChoice.tsx'
import { contentFor } from '../content/restrict.ts'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { playBgm, playCry, setAudioSettings, stopCry, unlockOnGesture } from './audio.ts'
import { bgmFor, situationFor } from './audio-tracks.ts'
import { loadBundledContent } from './content.ts'
import { DISCLAIMER } from './disclaimer.ts'
import { DebugBattle } from './screens/DebugBattle.tsx'
import { BattleResult } from './screens/BattleResult.tsx'
import { MapView } from './screens/MapView.tsx'
import { PreBattle } from './screens/PreBattle.tsx'
import { NewGame } from './screens/NewGame.tsx'
import { Scouting } from './panels/Scouting.tsx'
import { battleTexts, opponentOf } from './battle-texts.ts'
import { purposeKind, useUiStore } from './store.ts'
import { MEMORY_ONLY, useSaves } from './saves.ts'
import { highlights, type Highlight } from './highlights.ts'
import { useSettings } from './settings.ts'
import { SettingsMenu } from './components/SettingsMenu.tsx'
import { EventModal } from './modals/EventModal.tsx'
import { Tutorial } from './modals/Tutorial.tsx'
import { Title } from './screens/Title.tsx'
import { FirstGoal, goalStart, type GoalStart } from './components/FirstGoal.tsx'

const BattleView = lazy(() => import('../battle-view/BattleView.tsx').then(m => ({ default: m.BattleView })))
const CutInGallery = lazy(() => import('../battle-view/CutInGallery.tsx').then(m => ({ default: m.CutInGallery })))
const EffectGallery = lazy(() => import('../battle-view/EffectGallery.tsx').then(m => ({ default: m.EffectGallery })))

/** Dev previews of the big-event modal: ?debug=modal (legend, capital countdown) and ?debug=ending (victory, defeat). */
const PREVIEW: Record<'modal' | 'ending', Highlight[]> = {
  modal: [
    { index: 0, title: '전설의 포켓몬', text: '프리져가 동료가 되었다!', species: 'articuno', tone: 'good' },
    { index: 1, title: '상대 수도 점령', text: '성도의 수도 금빛시티을(를) 점령했다! 3개월 동안 지키면 성도은(는) 무너진다.', species: null, tone: 'good', countdown: { left: 3, total: 3 } },
  ],
  ending: [
    { index: 0, title: '승리!', text: '정복 승리', species: null, tone: 'good', ending: { won: true, kind: '정복 승리' } },
    { index: 1, title: '패배', text: '수도 상실 패배', species: null, tone: 'bad', ending: { won: false, kind: '수도 상실 패배' } },
  ],
}

export function App() {
  const fullContent = useMemo(() => loadBundledContent(), [])
  const [ui, dispatch] = useUiStore(fullContent)
  const saves = useSaves(fullContent)
  // Phase 14 N8: the content of the game on screen (a pre-Sinnoh save keeps its three regions).
  const content = ui.screen === 'new-game' ? fullContent : contentFor(fullContent, ui.game)
  const settings = useSettings()
  // playtest-7 C5: sound waits for the first gesture; music follows the battle screen.
  useEffect(() => { unlockOnGesture() }, [])
  useEffect(() => { setAudioSettings({ bgmOn: settings.bgm.on, bgmVolume: settings.bgm.volume, sfxOn: settings.sfx.on, sfxVolume: settings.sfx.volume }) }, [settings.bgm, settings.sfx])
  // playtest-8 S1: from the pre-battle screen through the battle, without a restart when the track stays.
  const track = ui.screen === 'pre-battle' ? bgmFor(situationFor(ui.purpose, ui.game, content))
    : ui.screen === 'battle' ? bgmFor(ui.battle.situation ?? situationFor(ui.battle.purpose, ui.battle.before, content, ui.battle.logs)) : null
  useEffect(() => { playBgm(track); if (!track) stopCry() }, [track])
  // Phase 15 T1: a reward put off with "나중에" waits until next month.
  const [laterTurn, setLaterTurn] = useState<number | null>(null)
  const [tutorial, setTutorial] = useState(false)
  // playtest-7 C6: the story screen (from the result panel or the ending modal); stays open across a replay.
  const [story, setStory] = useState(false)
  // playtest-6 D4: the first goal after the first-run walkthrough.
  const [goal, setGoal] = useState<GoalStart | null>(null)
  // playtest-5 T1: the title once per launch, before region selection.
  const [titleOpen, setTitleOpen] = useState(() => settings.title)
  // A new screen starts at the top (the start button sits low on the new-game page).
  useEffect(() => { window.scrollTo(0, 0) }, [ui.screen])
  const game = ui.screen === 'new-game' ? null : ui.game
  // S1: autosave whenever a month ends (and when a game starts or is loaded).
  const saved = useRef<string | null>(null)
  useEffect(() => {
    if (!game || saves.slot === null) return
    const key = `${saves.slot}:${game.seed}:${game.turn}:${game.status}`
    if (saved.current === key) return
    saved.current = key
    void saves.autosave(game)
  }, [game, saves])
  // playtest-2 E: big events since the last one acknowledged (a loaded game starts with none).
  const [seen, setSeen] = useState(0)
  const [preview, setPreview] = useState(0)
  const player = game?.factions.find(f => f.controller === 'player')
  // playtest-4 U4: the walkthrough on the map the first time (or when asked from Settings); events wait for it.
  const showTutorial = ui.screen === 'map' && (tutorial || !settings.tutorialSeen)
  const rewardOpen = !!(ui.screen === 'map' && player?.pendingRewards?.length && laterTurn !== game?.turn)
  const pending = game && player && ui.screen === 'map' && !showTutorial ? highlights(game.log, seen, player.id, content, { ownerOf: id => game.nodes.find(n => n.id === id)?.owner ?? null, result: game.result }) : []
  const params = new URLSearchParams(window.location.search)
  const debug = params.get('debug')
  // Mock battles are a dev tool (review N13): only with ?dev=1.
  const dev = params.get('dev') === '1'
  const showTitle = titleOpen && ui.screen === 'new-game' && !debug

  return (
    <main className="app" inert={!!pending[0] || preview > 0 || showTutorial || showTitle || rewardOpen}>
      <header className="app-head">
        <h1>POKE-WAR</h1>
        <SettingsMenu theme={settings.theme} onTheme={settings.setTheme} title={settings.title} onTitle={settings.setTitle} fx={settings} sound={settings} {...(ui.screen === 'map' ? { onTutorial: () => setTutorial(true) } : {})} />
      </header>
      <p className="disclaimer" role="note">{DISCLAIMER}</p>
      {ui.screen === 'map' && ui.notice && (
        <p className="save-warning" role="alert">
          {ui.notice} <button type="button" className="small" onClick={() => dispatch({ type: 'dismiss-notice' })}>닫기</button>
        </p>
      )}
      {saves.memoryOnly && <p className="save-warning" role="status">{MEMORY_ONLY}</p>}
      {saves.message && (
        <p className="save-warning" role="alert">
          {saves.message} <button type="button" className="small" onClick={saves.dismiss}>닫기</button>
        </p>
      )}
      {debug === 'modal' || debug === 'ending' ? (
        // Dev preview of the big-event modal (playtest-2 E): two events, then focus returns to the opener.
        <p><button type="button" onClick={() => setPreview(2)}>모달 열기</button></p>
      ) : debug === 'battle' ? (
        <DebugBattle content={content} />
      ) : debug === 'cutin' ? (
        <Suspense fallback={<p>불러오는 중…</p>}><CutInGallery content={content} /></Suspense>
      ) : debug === 'effects' ? (
        <Suspense fallback={<p>불러오는 중…</p>}><EffectGallery /></Suspense>
      ) : ui.screen === 'new-game' ? (
        <NewGame content={content} saves={saves.saves}
          onStart={options => { saves.claimSlot(); setSeen(0); dispatch({ type: 'start', options }) }}
          onContinue={async slot => { const g = await saves.continueSlot(slot); if (g) { setSeen(g.log.length); dispatch({ type: 'load', game: g }) } }}
          onDelete={slot => void saves.removeSlot(slot)}
          onImport={async file => { const g = await saves.importFile(file); if (g) { setSeen(g.log.length); dispatch({ type: 'load', game: g }) } }} />
      ) : ui.screen === 'pre-battle' ? (
        <PreBattle content={content} game={ui.game} kind={purposeKind(ui.purpose)} {...battleTexts(ui.purpose, ui.game, content)} opponent={opponentOf(ui.purpose, ui.game, content)}
          {...(ui.error ? { error: ui.error } : {})}
          {...('squadId' in ui.purpose ? {
            // Invasions, gyms and bosses fight with the members of the chosen squad (R4).
            candidates: ui.game.factions.find(f => f.controller === 'player')!.squads.find(s => s.id === (ui.purpose as { squadId: string }).squadId)?.pokemonIds ?? [],
          } : {})}
          {...(ui.purpose.kind === 'invasion' ? { aside: <Scouting content={content} game={ui.game} target={ui.purpose.target} /> } : {})}
          onStart={(units, tactic) => dispatch({ type: 'start-battle', units, tactic })}
          onCancel={() => dispatch({ type: 'back-to-map' })} />
      ) : ui.screen === 'battle' ? (
        <Suspense fallback={<p>전투 화면을 불러오는 중…</p>}>
          {ui.battle.replay && <p className="battle-step" role="status">전투 다시보기 — 결과는 이미 반영되어 있어 게임은 바뀌지 않습니다{ui.battle.replayDiffers ? '. 이 전투는 지금 버전으로 다시 계산한 것이라 실제 기록과 다를 수 있습니다' : ''}</p>}
          {ui.battle.logs.length > 1 && <p className="battle-step" role="status">연전 {ui.index + 1} / {ui.battle.logs.length}</p>}
          <BattleView key={ui.index} log={ui.battle.logs[ui.index]!} content={content} cutInShort={settings.cutInShort} reduceFx={settings.reduceFx} onCutIn={playCry} cryOnce={settings.cryOnce} onFinished={() => { stopCry(); dispatch({ type: 'battle-finished' }) }} />
        </Suspense>
      ) : ui.screen === 'battle-result' ? (
        <BattleResult content={content} game={ui.game} battle={ui.battle} onBack={() => dispatch({ type: 'back-to-map' })} />
      ) : (
        <MapView
          content={content}
          game={ui.game}
          onNextMonth={() => dispatch({ type: 'next-month' })}
          onQuit={() => dispatch({ type: 'quit' })}
          onExport={() => saves.exportGame(ui.game)}
          {...(saves.slot !== null ? { slot: saves.slot } : {})}
          onCommand={command => dispatch({ type: 'command', command })}
          {...(dev ? { onMockBattle: () => dispatch({ type: 'open-pre-battle', purpose: { kind: 'mock' } }) } : {})}
          onChallenge={purpose => dispatch({ type: 'open-pre-battle', purpose })}
          story={story} onStory={setStory}
          onReplay={(replay, nodeId) => dispatch({ type: 'replay', replay, ...(nodeId ? { nodeId } : {}) })}
        />
      )}
      {preview > 0 && <EventModal content={content} event={PREVIEW[debug === 'ending' ? 'ending' : 'modal'][2 - preview]!} left={preview - 1} onClose={() => setPreview(p => p - 1)} />}
      {goal && player && ui.screen === 'map' && <FirstGoal start={goal} faction={player} log={game!.log} onClose={() => setGoal(null)} />}
      {showTitle && <Title onDone={() => setTitleOpen(false)} />}
      {showTutorial && <Tutorial content={content} onClose={() => { if (!settings.tutorialSeen && player) setGoal(goalStart(player, game?.log)); setTutorial(false); settings.setTutorialSeen(true) }} fallbackFocus={() => document.querySelector<HTMLElement>('.settings > button')} />}
      {!pending[0] && !showTutorial && ui.screen === 'map' && player?.pendingRewards?.[0] && laterTurn !== game!.turn && (
        <RewardChoice content={content} reward={player.pendingRewards[0]} onLater={() => setLaterTurn(game!.turn)}
          onPick={option => dispatch({ type: 'command', command: { type: 'choose-reward', faction: player.id, rewardId: player.pendingRewards![0]!.id, option } })} />
      )}
      {pending[0] && <EventModal content={content} event={pending[0]} left={pending.length - 1} onClose={() => setSeen(pending[0]!.index + 1)} onStory={() => setStory(true)} />}
    </main>
  )
}
