/**
 * Seeded, serializable, pure PRNG (sfc32, seeded via splitmix32).
 * Every function takes an RngState and returns the next state — the caller
 * stores it back into GameState. Math.random is banned project-wide.
 */
export type RngState = readonly [number, number, number, number]

export interface Draw<T> {
  value: T
  rng: RngState
}

function splitmix32(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b)
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35)
    return (z ^ (z >>> 16)) >>> 0
  }
}

export function createRng(seed: number): RngState {
  const sm = splitmix32(seed)
  let state: RngState = [sm(), sm(), sm(), sm()]
  // Warm up to decorrelate nearby seeds.
  for (let i = 0; i < 12; i++) state = next(state).rng
  return state
}

/** Uniform float in [0, 1). */
export function next(rng: RngState): Draw<number> {
  let [a, b, c, d] = rng
  const t = (((a + b) >>> 0) + d) >>> 0
  d = (d + 1) >>> 0
  a = b ^ (b >>> 9)
  b = (c + (c << 3)) >>> 0
  c = ((c << 21) | (c >>> 11)) >>> 0
  c = (c + t) >>> 0
  return { value: t / 4294967296, rng: [a >>> 0, b, c, d] }
}

/** Integer in [min, max], both inclusive. */
export function int(rng: RngState, min: number, max: number): Draw<number> {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`int: invalid range [${min}, ${max}]`)
  }
  const r = next(rng)
  return { value: min + Math.floor(r.value * (max - min + 1)), rng: r.rng }
}

/** True with probability p (p ≤ 0 never, p ≥ 1 always; no clamping needed). Always consumes one draw. */
export function chance(rng: RngState, p: number): Draw<boolean> {
  const r = next(rng)
  return { value: r.value < p, rng: r.rng }
}

export function pick<T>(rng: RngState, arr: readonly T[]): Draw<T> {
  if (arr.length === 0) throw new RangeError('pick: empty array')
  const r = int(rng, 0, arr.length - 1)
  return { value: arr[r.value] as T, rng: r.rng }
}

export interface WeightedEntry<T> {
  item: T
  weight: number
}

export function weighted<T>(rng: RngState, table: readonly WeightedEntry<T>[]): Draw<T> {
  const total = table.reduce((sum, e) => sum + Math.max(0, e.weight), 0)
  if (total <= 0) throw new RangeError('weighted: total weight must be > 0')
  const r = next(rng)
  let roll = r.value * total
  for (const e of table) {
    if (e.weight <= 0) continue
    roll -= e.weight
    if (roll < 0) return { value: e.item, rng: r.rng }
  }
  // Floating point edge: return the last positive-weight entry.
  const last = [...table].reverse().find(e => e.weight > 0) as WeightedEntry<T>
  return { value: last.item, rng: r.rng }
}
