/**
 * Headless AI-only simulation: npm run sim -- --seed 42 --turns 36 [--length 24|36|unlimited] [--check-determinism] [--json]
 * Runs in plain Node (no DOM): imports only the headless layers.
 */
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { serialize } from '../src/core/serialize.ts'
import { playAiTurn } from '../src/ai/index.ts'
import { advanceMonth, newGame } from '../src/systems/index.ts'
import type { GameLength, GameState } from '../src/core/types.ts'
import { parseContentPack, type ContentPack } from '../src/content/load.ts'
import { readContentDir } from './lib/read-content.ts'

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '42' },
    turns: { type: 'string', default: '36' },
    length: { type: 'string', default: '36' },
    content: { type: 'string', default: 'content' },
    'check-determinism': { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
  },
})

const seed = Number(values.seed)
const turns = Number(values.turns)
const length: GameLength = values.length === 'unlimited' ? 'unlimited' : (Number(values.length) as 24 | 36)
if (!Number.isInteger(seed) || !Number.isInteger(turns) || turns < 0) throw new Error('--seed and --turns must be integers')
if (length !== 'unlimited' && length !== 24 && length !== 36) throw new Error('--length must be 24, 36 or unlimited')

const loadStart = performance.now()
const content = parseContentPack(readContentDir(values.content))
const loadMs = performance.now() - loadStart

function run(pack: ContentPack): { state: GameState; perTurn: number[] } {
  // The sim needs a nominal player slot; every faction is then handed to the AI.
  const region = pack.regions[0]!
  const trainer = pack.trainers.find(t => t.region === region.id)!
  const created = newGame({ seed, playerRegion: region.id, playerTrainer: trainer.id, gender: 'male', length, starterChoice: trainer.starters.choice[0] }, pack)
  let state: GameState = { ...created, factions: created.factions.map(f => ({ ...f, controller: 'ai' as const })) }
  const perTurn: number[] = []
  for (let i = 0; i < turns && state.status === 'playing'; i++) {
    const t0 = performance.now()
    state = advanceMonth(playAiTurn(state, pack), pack)
    perTurn.push(performance.now() - t0)
  }
  return { state, perTurn }
}

const hash = (s: GameState) => createHash('sha256').update(serialize(s)).digest('hex').slice(0, 16)

const t0 = performance.now()
const { state, perTurn } = run(content)
const total = performance.now() - t0
const stateHash = hash(state)
const deterministic = values['check-determinism'] ? hash(run(content).state) === stateHash : null

const summary = {
  seed,
  turns: state.turn,
  status: state.status,
  factions: state.factions.map(f => ({
    id: f.id,
    trainer: f.trainerId,
    nodes: state.nodes.filter(n => n.owner === f.id).length,
    pokemon: f.pokemon.length,
    ...f.resources,
  })),
  stateHash,
  ms: { contentLoad: round(loadMs), total: round(total), perTurnMax: round(Math.max(0, ...perTurn)) },
  deterministic,
}

function round(x: number): number {
  return Math.round(x * 100) / 100
}

if (values.json) {
  console.log(JSON.stringify(summary))
} else {
  console.log(`seed ${seed} · turns ${summary.turns} · status ${summary.status}`)
  console.table(summary.factions)
  console.log(`state hash ${stateHash}${deterministic === null ? '' : ` · deterministic: ${deterministic}`}`)
  console.log(`time: content load ${summary.ms.contentLoad}ms, sim ${summary.ms.total}ms, slowest turn ${summary.ms.perTurnMax}ms`)
}
if (deterministic === false) process.exitCode = 1
