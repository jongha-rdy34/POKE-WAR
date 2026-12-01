/**
 * Dev/demo mock battle (T19): the faction's chosen units fight a sample army drawn
 * from its own nodes' encounter tables at the average level of the chosen units
 * (or `enemyLevel` when given — used by the sim to stand in for the league schedule).
 * mockBattleWithLog also returns the log for battle-view; the log is not saved.
 */
import type { ContentPack } from '../../content/load.ts'
import type { CommandHandler } from '../../core/commands.ts'
import { pick, weighted, type RngState } from '../../core/rng.ts'
import type { Command, GameState } from '../../core/types.ts'
import { maxHp } from '../roster/stats.ts'
import { applyBattleResult } from './apply.ts'
import { validateDeploy } from './deploy.ts'
import { simulateBattle } from './simulate.ts'
import { factionModifiers } from '../trainers/abilities.ts'
import type { BattleLog, BattleSetup, BattleUnitSetup, Cell } from './types.ts'

type Mock = Extract<Command, { type: 'mock-battle' }>

export function validateMock(state: GameState, cmd: Mock, content: ContentPack): string | null {
  if (cmd.enemyLevel !== undefined && (!Number.isInteger(cmd.enemyLevel) || cmd.enemyLevel < 1 || cmd.enemyLevel > 100)) return 'enemyLevel must be 1..100'
  const deploy = validateDeploy(state, cmd.faction, cmd.units, 'mock', content)
  if (deploy) return deploy
  if (!state.nodes.some(n => n.owner === cmd.faction)) return 'no territory to draw a sample army from'
  return null
}

function sampleArmy(state: GameState, cmd: Mock, content: ContentPack, rng0: RngState): { units: BattleUnitSetup[]; rng: RngState } {
  const g = content.balance.battle.grids.mock!
  const f = state.factions.find(x => x.id === cmd.faction)!
  const chosen = cmd.units.map(u => f.pokemon.find(p => p.id === u.pokemonId)!)
  const level = cmd.enemyLevel ?? Math.max(1, Math.round(chosen.reduce((a, p) => a + p.level, 0) / chosen.length))
  const owned = state.nodes.filter(n => n.owner === cmd.faction && (content.encounters[n.id]?.length ?? 0) > 0)
  let rng = rng0
  const units: BattleUnitSetup[] = []
  for (let i = 0; i < chosen.length; i++) {
    const node = pick(rng, owned)
    const entry = weighted(node.rng, content.encounters[node.value.id]!.map(e => ({ item: e.species, weight: e.weight })))
    rng = entry.rng
    const cell: Cell = { x: g.width - 1 - Math.floor(i / g.height), y: i % g.height }
    units.push({ pokemonId: `wild-${i}`, species: entry.value, level, hp: maxHp(content.species[entry.value]!, level, content.balance), role: 'hold', cell })
  }
  return { units, rng }
}

export function mockBattleWithLog(state: GameState, cmd: Mock, content: ContentPack): { state: GameState; log: BattleLog } {
  const f = state.factions.find(x => x.id === cmd.faction)!
  const army = sampleArmy(state, cmd, content, state.rng)
  const setup: BattleSetup = {
    kind: 'mock',
    attacker: {
      faction: cmd.faction, commander: f.trainerId, tactic: cmd.tactic, modifiers: factionModifiers(f, content),
      units: cmd.units.map(u => {
        const mon = f.pokemon.find(p => p.id === u.pokemonId)!
        return { pokemonId: mon.id, species: mon.species, level: mon.level, hp: mon.hp, role: u.role, cell: u.cell }
      }),
    },
    defender: { faction: null, commander: null, tactic: 'defensive', modifiers: { damageDealt: 1, damageTaken: 1 }, units: army.units },
  }
  const out = simulateBattle(setup, army.rng, content)
  const next = applyBattleResult({ ...state, rng: out.rng }, out.log, { attacker: cmd.faction, defender: null }, content)
  return { state: next, log: out.log }
}

export const mockBattle: CommandHandler<Mock> = {
  validate: validateMock,
  apply: (state, cmd, content) => mockBattleWithLog(state, cmd, content).state,
}
