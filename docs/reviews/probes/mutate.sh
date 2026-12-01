#!/usr/bin/env bash
# usage: file  old  new  label
m() {
  local f=$1 old=$2 new=$3 label=$4
  cp "$f" "$f.bak"
  python3 - "$f" "$old" "$new" <<'PY'
import sys
f,old,new=sys.argv[1:4]
s=open(f).read()
assert s.count(old)==1, (f, old, s.count(old))
open(f,'w').write(s.replace(old,new))
PY
  if npx vitest run >/dev/null 2>&1; then echo "SURVIVED  $label"; else echo "killed    $label"; fi
  mv "$f.bak" "$f"
}
m src/systems/battle/apply.ts "const catchUp = ctx.won ?" "const catchUp = true ?" "R1 catch-up only on win"
m src/systems/battle/apply.ts "Math.max(0, Math.min(raw, cap))" "Math.max(0, raw)" "R1 +5 level cap"
m src/systems/battle/simulate.ts "ratio('attacker') > ratio('defender')" "ratio('attacker') >= ratio('defender')" "time-limit tie -> defender"
m src/systems/battle/grid.ts "&& !(i.prev && sameCell(c, i.prev))" "" "R2 no step back to prev cell"
m src/systems/roster/recovery.ts "turn > mon.faintedTurn + 1" "turn > mon.faintedTurn" "fainted sits out next month"
m src/systems/roster/special-evolution.ts "(month % 2 === 1) === (content.balance.evolution.dayMonths === 'odd')" "(month % 2 === 0) === (content.balance.evolution.dayMonths === 'odd')" "day/night parity"
m src/systems/roster/capture.ts "const success = enc.guaranteed || roll.value" "const success = roll.value" "guaranteed capture"
m src/systems/battle/simulate.ts "const areaMult = hits.length > 1 ? B.areaMultiplier : 1" "const areaMult = 1" "area x0.75 when 2+ hit"
m src/systems/battle/simulate.ts "if (u.role === 'rear' && range >= 2 && distance(u.cell, closest.cell) <= 1) {" "if (false) {" "rear steps back"
m src/systems/battle/simulate.ts "(move.contact ? B.contactDamageMultiplier : 1)" "1" "contact multiplier"
m src/systems/battle/simulate.ts "B.roles[t.role]!.taken * B.tactics[theirs.tactic]!.taken" "1" "defender role/tactic taken mods"
m src/systems/battle/targeting.ts "case 'hold': return t.hp / t.maxHp" "case 'hold': return t.hp" "hold targets lowest HP ratio"
m src/systems/battle/simulate.ts "? (c: Cell) => (u.side === 'attacker' ? c.x <= grid.deployColumns - 1 + B.holdAdvance : c.x >= grid.width - grid.deployColumns - B.holdAdvance)" "? (_c: Cell) => true" "hold advance limit"
m src/systems/battle/simulate.ts "b.stats.speed - a.stats.speed ||" "a.stats.speed - b.stats.speed ||" "speed order"
m src/systems/battle/apply.ts "faintedTurn: u.fainted ? s.turn : mon.faintedTurn" "faintedTurn: mon.faintedTurn" "apply sets faintedTurn"
m src/systems/battle/apply.ts "const counts = log.kind !== 'mock'" "const counts = true" "mock does not raise tension"
m src/systems/roster/evolution.ts "hp: mon.hp === 0 ? 0 : Math.max(1, mon.hp + after - before)" "hp: Math.max(1, mon.hp + after - before)" "fainted stays 0 on evolve"
m src/systems/roster/special-evolution.ts "if ((c.knownMove || c.heldItem || c.partySpecies) && mon.level < e.conditionLevel) return false" "" "knownMove -> conditionLevel"
m src/systems/battle/simulate.ts "if (B.useAccuracy && move.accuracy !== null) {" "if (false) {" "accuracy / miss"
