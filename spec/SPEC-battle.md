# Spec: battle — 초안 (부분)

- 상태: **부분 초안.** T5에서 대표 기술 규칙만 확정해 적는다. 격자·틱·로그 계약은 T16에서 이 문서에 채우고 head 검토를 받는다.
- 근거: `spec/SPEC.md`(기술 행, Open Questions 1번)

## 대표 기술 (T5 구현)
### 기술 표
- `content/moves-by-type.json`: 타입 18개 × 단계 3개의 기술 id 표. 위력·타입·분류·대상은 PokeAPI 값을 그대로 쓴다(`content/generated/moves.json`).
- 종이 배우는 기술: 주 타입의 단계 기술 1개. 두 번째 타입이 있으면 그 타입의 같은 단계 기술 1개를 더한다.
- 종별 전용기: `content/move-overrides.json`의 `species`에 적으면 표 결과를 통째로 대체한다.

### 어느 단계의 표를 쓰는가 (SPEC Open Question → 제안대로 확정)
| 진화 계열 | 1단계 종 | 2단계 종 | 3단계 종 |
| --- | --- | --- | --- |
| 진화하지 않음 (`maxStage` 1) | 최종(3) 표 | — | — |
| 2단계 계열 (`maxStage` 2) | 1 표 | 최종(3) 표 | — |
| 3단계 계열 (`maxStage` 3) | 1 표 | 2 표 | 3 표 |

- `maxStage`는 그 종이 속한 가지에서 도달할 수 있는 가장 깊은 단계다. 아기 포켓몬(피츄 등)도 1단계로 센다. 예: 피츄(1) → 피카츄(2) → 라이츄(3).
- 예: 파이리 불꽃세례 → 리자드 화염방사 → 리자몽 불대문자 + 에어슬래시. 이브이(1/2) 몸통박치기, 샤미드(2/2) 하이드로펌프. 켄타로스(1/1) 누르기.
- 구현: `src/content/moves.ts` `tableStage`, `movesForSpecies`.

### 사거리·쿨타임·범위 파생 (로드할 때 `balance.json`으로 계산)
- 접촉 여부: 물리기는 접촉으로 본다. PokeAPI에 접촉 정보가 없으므로, 비접촉 물리기는 `move-overrides.json`의 `moves.<id>.contact: false`로 관리한다.
- 사거리: 특수기 = `balance.moves.range.long`, 접촉 물리기 = `melee`, 비접촉 물리기 = `mid`.
- 범위기: PokeAPI 대상이 `balance.moves.areaTargets`에 있으면 범위기다(`all-opponents`, `all-other-pokemon` 등).
- 쿨타임(틱): `max(minTicks, round(baseTicks + 위력 × ticksPerPower))`.
- 예외: `move-overrides.json`의 `moves.<id>`에서 `range`, `cooldownTicks`, `area`, `contact`를 덮어쓴다.
- 구현: `src/content/moves.ts` `battleMove`.
