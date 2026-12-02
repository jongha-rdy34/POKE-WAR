import { lazy, Suspense, useMemo } from 'react'
import { loadBundledContent } from './content.ts'
import { DISCLAIMER } from './disclaimer.ts'
import { DebugBattle } from './screens/DebugBattle.tsx'
import { BattleResult } from './screens/BattleResult.tsx'
import { MapView } from './screens/MapView.tsx'
import { PreBattle } from './screens/PreBattle.tsx'
import { NewGame } from './screens/NewGame.tsx'
import { Scouting } from './panels/Scouting.tsx'
import { battleTexts } from './battle-texts.ts'
import { purposeKind, useUiStore } from './store.ts'

const BattleView = lazy(() => import('../battle-view/BattleView.tsx').then(m => ({ default: m.BattleView })))
const EffectGallery = lazy(() => import('../battle-view/EffectGallery.tsx').then(m => ({ default: m.EffectGallery })))

export function App() {
  const content = useMemo(() => loadBundledContent(), [])
  const [ui, dispatch] = useUiStore(content)
  const params = new URLSearchParams(window.location.search)
  const debug = params.get('debug')
  // Mock battles are a dev tool (review N13): only with ?dev=1.
  const dev = params.get('dev') === '1'

  return (
    <main className="app">
      <h1>POKE-WAR</h1>
      <p className="disclaimer" role="note">{DISCLAIMER}</p>
      {debug === 'battle' ? (
        <DebugBattle content={content} />
      ) : debug === 'effects' ? (
        <Suspense fallback={<p>불러오는 중…</p>}><EffectGallery /></Suspense>
      ) : ui.screen === 'new-game' ? (
        <NewGame content={content} onStart={options => dispatch({ type: 'start', options })} />
      ) : ui.screen === 'pre-battle' ? (
        <PreBattle content={content} game={ui.game} kind={purposeKind(ui.purpose)} {...battleTexts(ui.purpose, ui.game, content)}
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
          {ui.battle.logs.length > 1 && <p className="battle-step" role="status">연전 {ui.index + 1} / {ui.battle.logs.length}</p>}
          <BattleView key={ui.index} log={ui.battle.logs[ui.index]!} content={content} onFinished={() => dispatch({ type: 'battle-finished' })} />
        </Suspense>
      ) : ui.screen === 'battle-result' ? (
        <BattleResult content={content} game={ui.game} battle={ui.battle} onBack={() => dispatch({ type: 'back-to-map' })} />
      ) : (
        <MapView
          content={content}
          game={ui.game}
          onNextMonth={() => dispatch({ type: 'next-month' })}
          onQuit={() => dispatch({ type: 'quit' })}
          onCommand={command => dispatch({ type: 'command', command })}
          {...(dev ? { onMockBattle: () => dispatch({ type: 'open-pre-battle', purpose: { kind: 'mock' } }) } : {})}
          onChallenge={purpose => dispatch({ type: 'open-pre-battle', purpose })}
        />
      )}
    </main>
  )
}
