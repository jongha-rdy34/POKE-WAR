import { parseContentPack } from '../../../src/content/load.ts'
import { readContentDir } from '../../../scripts/lib/read-content.ts'
import { gainExp } from '../../../src/systems/roster/evolution.ts'
import { makePokemon } from '../../../src/systems/roster/pokemon.ts'
import { expForLevel } from '../../../src/systems/roster/exp.ts'
const raw = readContentDir('content')
let t = performance.now(); const content = parseContentPack(raw); console.log('parse ms', (performance.now() - t).toFixed(1))
for (const sp of ['tyrogue', 'wurmple', 'burmy', 'combee']) {
  const mon = makePokemon('pk-1', sp, 19, content)
  const st: any = { turn: 0, log: [], factions: [{ id: 'kanto', pokemon: [mon] }] }
  const out = gainExp(st, 'kanto', 'pk-1', expForLevel(content.species[sp]!.growthRate, 21), content, true)
  console.log(sp, '→', out.factions[0].pokemon[0].species)
}
