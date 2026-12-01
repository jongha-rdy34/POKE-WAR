import { useMemo } from 'react'
import { loadBundledContent } from './content.ts'
import { DISCLAIMER } from './disclaimer.ts'
import { MapView } from './screens/MapView.tsx'
import { NewGame } from './screens/NewGame.tsx'
import { useUiStore } from './store.ts'

export function App() {
  const content = useMemo(() => loadBundledContent(), [])
  const [ui, dispatch] = useUiStore(content)

  return (
    <main className="app">
      <h1>POKE-WAR</h1>
      <p className="disclaimer" role="note">{DISCLAIMER}</p>
      {ui.screen === 'new-game' ? (
        <NewGame content={content} onStart={options => dispatch({ type: 'start', options })} />
      ) : (
        <MapView
          content={content}
          game={ui.game}
          onNextMonth={() => dispatch({ type: 'next-month' })}
          onQuit={() => dispatch({ type: 'quit' })}
          onCommand={command => dispatch({ type: 'command', command })}
        />
      )}
    </main>
  )
}
