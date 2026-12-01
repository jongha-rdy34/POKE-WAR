/**
 * Build-time PokeAPI client: disk cache in .cache/pokeapi, polite delay between
 * network requests, retries. Never used at runtime.
 *
 * Sources (same /api/v2 paths and JSON):
 *  - mirror (default): PokeAPI/api-data static dump on raw.githubusercontent.com
 *  - live: https://pokeapi.co
 * Fair use: https://pokeapi.co/docs/v2#fairuse — cache locally, limit request rate.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type PokeApiSource = 'mirror' | 'live'

export interface PokeApi {
  /** `/api/v2/<resource>/<id>/` or a resource list `/api/v2/<resource>/`. The mirror only serves numeric ids. */
  get(path: string): Promise<unknown>
  stats(): { cacheHits: number; network: number }
  /** Earliest/latest date (YYYY-MM-DD) the responses used in this build were downloaded. */
  retrieved(): { from: string; to: string } | null
}

export const SOURCE_URL: Record<PokeApiSource, string> = {
  mirror: 'https://raw.githubusercontent.com/PokeAPI/api-data/master/data',
  live: 'https://pokeapi.co',
}

export interface PokeApiOptions {
  source: PokeApiSource
  cacheDir: string
  delayMs: number
  /** Fail instead of hitting the network on a cache miss. */
  offline: boolean
}

const BASE: Record<PokeApiSource, (path: string) => string> = {
  mirror: path => `https://raw.githubusercontent.com/PokeAPI/api-data/master/data${path}index.json`,
  // Resource lists (`/api/v2/move/`) are paginated on the live API.
  live: path => (/^\/api\/v2\/[a-z-]+\/$/.test(path) ? `https://pokeapi.co${path}?limit=100000` : `https://pokeapi.co${path}`),
}

/** Normalizes `/api/v2/x/1/`, `https://pokeapi.co/api/v2/x/1/` and missing slashes. */
export function normalizePath(pathOrUrl: string): string {
  const i = pathOrUrl.indexOf('/api/v2/')
  if (i < 0) throw new Error(`Not a PokeAPI path: ${pathOrUrl}`)
  const p = pathOrUrl.slice(i)
  return p.endsWith('/') ? p : `${p}/`
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function createPokeApi(opts: PokeApiOptions): PokeApi {
  let cacheHits = 0
  let network = 0
  let lastRequest = 0
  let earliest = Infinity
  let latest = -Infinity
  const seen = (file: string) => {
    const t = statSync(file).mtimeMs
    earliest = Math.min(earliest, t)
    latest = Math.max(latest, t)
  }
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)

  async function fetchJson(url: string): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      const wait = lastRequest + opts.delayMs - Date.now()
      if (wait > 0) await sleep(wait)
      lastRequest = Date.now()
      try {
        const res = await fetch(url)
        if (res.status === 404) throw Object.assign(new Error(`404 ${url}`), { fatal: true })
        if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
        return await res.json()
      } catch (e) {
        if ((e as { fatal?: boolean }).fatal || attempt >= 4) throw e
        await sleep(500 * 2 ** attempt)
      }
    }
  }

  return {
    async get(pathOrUrl) {
      const path = normalizePath(pathOrUrl)
      const file = join(opts.cacheDir, `${path.replace(/^\/|\/$/g, '')}.json`)
      if (existsSync(file)) {
        cacheHits++
        seen(file)
        return JSON.parse(readFileSync(file, 'utf8'))
      }
      if (opts.offline) throw new Error(`Cache miss in offline mode: ${path}`)
      const data = await fetchJson(BASE[opts.source](path))
      network++
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify(data))
      seen(file)
      return data
    },
    stats: () => ({ cacheHits, network }),
    retrieved: () => (Number.isFinite(earliest) ? { from: day(earliest), to: day(latest) } : null),
  }
}
