import { DISCLAIMER } from './disclaimer.ts'

export function App() {
  return (
    <main className="app">
      <h1>POKE-WAR</h1>
      <p className="disclaimer" role="note">{DISCLAIMER}</p>
    </main>
  )
}
