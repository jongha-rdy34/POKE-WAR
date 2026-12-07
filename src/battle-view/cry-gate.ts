/**
 * playtest-8 S2 (also Codex #10 N1, cries repeating at 4×): with "legend cry only once" on, each
 * legend cries the first time it uses a signature move in a battle; off, every time. One gate per battle.
 */
export function createCryGate(): (species: string, once: boolean) => boolean {
  const heard = new Set<string>()
  return (species, once) => {
    if (once && heard.has(species)) return false
    heard.add(species)
    return true
  }
}
