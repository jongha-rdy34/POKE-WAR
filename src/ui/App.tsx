import { lazy, Suspense, useMemo } from 'react'
import { loadBundledContent } from './content.ts'
import { DISCLAIMER } from './disclaimer.ts'
import { DebugBattle } from './screens/DebugBattle.tsx'
import { BattleResult } from './screens/BattleResult.tsx'
import { MapView } from './screens/MapView.tsx'
import { PreBattle } from './screens/PreBattle.tsx'
import { NewGame } from './screens/NewGame.tsx'
import { useUiStore } from './store.ts'

const BattleView = lazy(() => import('../battle-view/BattleView.tsx').then(m => ({ default: m.BattleView })))
const EffectGallery = lazy(() => import('../battle-view/EffectGallery.tsx').then(m => ({ default: m.EffectGallery })))

export function App() {
  const content = useMemo(() => loadBundledContent(), [])
  const [ui, dispatch] = useUiStore(content)
  const debug = new URLSearchParams(window.location.search).get('debug')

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
        <PreBattle content={content} game={ui.game} {...(ui.error ? { error: ui.error } : {})}
          onStart={(units, tactic) => dispatch({ type: 'start-mock-battle', units, tactic })}
          onCancel={() => dispatch({ type: 'back-to-map' })} />
      ) : ui.screen === 'battle' ? (
        <Suspense fallback={<p>전투 화면을 불러오는 중…</p>}>
          <BattleView log={ui.battle.log} content={content} onFinished={() => dispatch({ type: 'battle-finished' })} />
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
          onMockBattle={() => dispatch({ type: 'open-pre-battle' })}
        />
      )}
    </main>
  )
}
