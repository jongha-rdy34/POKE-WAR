/**
 * npm run content:build [-- --offline] [--source mirror|live] [--only species,moves,encounters]
 * PokeAPI → content/generated/*.json (committed). Build time only.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { createPokeApi, type PokeApiSource } from './pokeapi.ts'
import { MoveOverrides, MovesByType } from '../../src/content/schema.ts'
import { buildEncounters, EncounterMap } from './encounters.ts'
import { buildMoves, neededMoveIds } from './moves.ts'
import { buildSpecies } from './species.ts'

const MAX_DEX = 493 // generations 1–4
const OUT = 'content/generated'

const { values } = parseArgs({
  options: {
    offline: { type: 'boolean', default: false },
    source: { type: 'string', default: process.env.POKEAPI_SOURCE ?? 'mirror' },
    only: { type: 'string' },
    delay: { type: 'string', default: '100' },
  },
})
if (values.source !== 'mirror' && values.source !== 'live') throw new Error(`--source must be mirror|live`)
const steps = new Set((values.only ?? 'species,moves,encounters').split(','))
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

const api = createPokeApi({
  source: values.source as PokeApiSource,
  cacheDir: '.cache/pokeapi',
  delayMs: Number(values.delay),
  offline: values.offline,
})
const log = (msg: string) => console.log(`[content:build] ${msg}`)
const write = (name: string, data: unknown) => {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(`${OUT}/${name}`, `${JSON.stringify(data, null, 1)}\n`)
  log(`wrote ${OUT}/${name}`)
}

const started = Date.now()
if (steps.has('species')) {
  const species = await buildSpecies(api, MAX_DEX, log)
  write('species.json', species)
}
if (steps.has('moves')) {
  const table = MovesByType.parse(readJson('content/moves-by-type.json'))
  const overrides = MoveOverrides.parse(readJson('content/move-overrides.json'))
  write('moves.json', await buildMoves(api, neededMoveIds(table, overrides)))
}
if (steps.has('encounters')) {
  const map = EncounterMap.parse(readJson('content/encounter-map.json'))
  const { encounters, report } = await buildEncounters(api, map, MAX_DEX)
  write('encounters.json', encounters)
  console.table(report)
}
log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s — cache hits ${api.stats().cacheHits}, network ${api.stats().network}`)
