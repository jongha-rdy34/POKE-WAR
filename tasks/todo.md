# Task List — POKE-WAR V1, 빌드 1~3단계

Source: `tasks/plan.md`, `spec/SPEC.md`
규칙:
- 작업마다 해당 agent-skills를 따른다(`incremental-implementation`, `test-driven-development`).
- 완료하면 체크하고 커밋한다.
- 체크포인트에서는 **멈추고 head 세션에 보고**한다.
- Definition of Done: `.claude/skills/planning-and-task-breakdown/references/shared/definition-of-done.md`
- 공통 검증 명령: `npm test && npm run typecheck && npm run lint && npm run build`

---

## Phase 1: Foundation

### T1: 프로젝트 스캐폴드
**Description:** Vite + React + TypeScript(strict) 프로젝트를 만든다. Vitest, ESLint를 설정하고, SPEC의 폴더 구조와 npm 스크립트를 만든다. 첫 화면에는 제목과 "비공식·비영리 팬게임, 닌텐도·게임프리크·포켓몬컴퍼니와 무관" 고지를 띄운다.
**Acceptance criteria:**
- [x] `npm run dev / build / preview / test / typecheck / lint`가 동작한다
- [x] `src/core|systems|ai`에서 DOM, React, Pixi를 import하면 lint가 실패한다(규칙으로 막음)
- [x] `.gitignore`에 `node_modules`, `dist`, `.cache`가 있다
**Verification:** 공통 검증 명령 통과, 브라우저에서 고지 화면 확인
**Dependencies:** None
**Files:** `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `src/main.tsx`, `src/ui/App.tsx`, `tests/smoke.test.ts`
**Scope:** M

### T2: 시드 RNG와 코어 타입 골격
**Description:** 상태를 직렬화할 수 있는 시드 RNG(예: sfc32나 mulberry32)와 `GameState`, `Faction`, `MapNode`, `Command`, `GameEvent` 타입 골격을 만든다.
**Acceptance criteria:**
- [x] 같은 시드면 같은 수열이 나오고, RNG 상태를 저장했다가 복원해도 이어지는 수열이 같다
- [x] `int(min,max)`, `chance(p)`, `pick(arr)`, `weighted(table)` 유틸 함수가 있다
- [x] 저장소 전체에 `Math.random` 사용이 0건이다(lint 규칙)
**Verification:** `npm test -- rng`
**Dependencies:** T1
**Files:** `src/core/rng.ts`, `src/core/types.ts`, `tests/core/rng.test.ts`
**Scope:** S

### T3: 콘텐츠 스키마와 로더
**Description:** zod로 종, 기술, 지역(거점·간선·수도·항구), 트레이너, balance 스키마를 정의하고, 로더와 테스트용 미니 팩을 만든다.
**Acceptance criteria:**
- [x] 미니 팩(지역 2개, 종 10, 기술 10)이 검증을 통과한다
- [x] 잘못된 팩은 어느 필드가 틀렸는지 알려 주는 에러로 실패한다
- [x] 트레이너 초안(`docs/design/03-trainers-draft.md`)의 관동·성도·호연 데이터를 `content/trainers/*.json`으로 옮긴다. 능력과 퀘스트는 아직 데이터만 둔다
**Verification:** `npm test -- content`
**Dependencies:** T1
**Files:** `src/content/schema.ts`, `src/content/load.ts`, `tests/fixtures/mini-pack/*`, `content/trainers/*.json`, `content/balance.json`
**Scope:** M

### T4: `content:build` ① 종 데이터
**Description:** PokeAPI에서 1~4세대(493종)의 한국어 이름, 타입, 종족값, 포획률, 경험치 그룹, 진화 체인(단계, 조건: 레벨·돌·교환), 스프라이트 URL(정면·후면)을 받아 `content/generated/species.json`을 만든다. 응답은 `.cache/`에 캐시하고 요청 간격을 둔다.
**Acceptance criteria:**
- [x] 493종이 생성되고 T3 스키마 검증을 통과한다
- [x] 진화 단계(1/2/3)와 진화 조건이 들어 있다(예: 파이리 Lv16 → 리자드, 이브이 돌 진화)
- [x] 캐시가 있으면 네트워크 없이 다시 생성할 수 있다
**Verification:** `npm run content:build` 후 `npm test -- content`, 샘플 3종을 눈으로 확인
**Dependencies:** T3
**Files:** `scripts/content-build/species.ts`, `scripts/content-build/pokeapi.ts`, `content/generated/species.json`
**Scope:** M

### T5: `content:build` ② 대표 기술 표
**Description:**
- `content/moves-by-type.json`(타입 × 진화 단계 → 기술 id)을 수작업 초안으로 만든다. SPEC 예시를 반영한다: 불꽃 1단계 불꽃세례, 2단계 화염방사, 3단계 불대문자 / 비행 3단계 에어슬래시.
- 스크립트로 기술의 위력, 타입, 분류, 대상, 한국어 이름을 받는다.
- 사거리, 쿨타임, 범위를 SPEC 규칙대로 파생하고, 예외는 덮어쓰기 파일로 관리한다.
**Acceptance criteria:**
- [x] 18개 타입 × 3단계 표가 채워져 있다
- [x] 진화하지 않는 종은 최종 단계 표를 쓰고, 2단계 진화 계열은 1단계 → 최종 단계 표를 쓴다(SPEC Open Question의 제안대로 구현하고 `SPEC-battle.md`에 적는다)
- [x] 종마다 배우는 기술을 결정하는 함수가 있고, 테스트에 리자몽 = 불대문자 + 에어슬래시가 있다
**Verification:** `npm test -- moves`
**Dependencies:** T3, T4
**Files:** `content/moves-by-type.json`, `content/move-overrides.json`, `scripts/content-build/moves.ts`, `src/content/moves.ts`, `tests/content/moves.test.ts`
**Scope:** M

### T6: 지역 그래프와 출현표
**Description:**
- 관동·성도·호연 지역 그래프를 수작업으로 작성한다. 지역마다 원작 지명 거점 7개, 수도 1개, 항구 1개 이상을 둔다.
- 간선은 원작 지리를 따른다. 관동↔성도는 육로 1~2개, 호연은 해로로만 연결한다.
- 거점 ↔ PokeAPI location-area 매핑 파일로 출현표(종, 레벨 범위, 가중치)를 추출한다. 누락된 거점은 수작업으로 보충한다.
**Acceptance criteria:**
- [x] 21개 거점이 스키마를 통과하고, 그래프가 연결되어 있다(해로 포함)
- [x] 모든 거점에 출현표가 있다(최소 3종)
- [x] 수도가 어느 거점인지 head 확인용 표가 PR 또는 보고에 들어 있다
**Verification:** `npm test -- regions`, 그래프 연결성 테스트
**Dependencies:** T3, T4
**Files:** `content/regions/{kanto,johto,hoenn}.json`, `content/encounter-map.json`, `scripts/content-build/encounters.ts`, `tests/content/regions.test.ts`
**Scope:** M

### T7: 게임 생성과 월 턴 파이프라인
**Description:**
- `createGame({ seed, playerRegion, playerTrainer, gender, length })`로 진영 3개, 거점 소유, 시작 자원을 초기화한다.
- `advanceTurn(state, content)`이 SPEC 순서대로 시스템 훅을 호출한다. 지금은 빈 훅이다.
- 월/년 카운터와 이벤트 로그를 두고, 판 길이에 도달하면 종료 상태가 된다.
**Acceptance criteria:**
- [x] 같은 입력이면 36턴 후 상태가 깊은 비교로 같다
- [x] 판 길이(24/36/무제한)대로 종료된다
- [x] 명령 검증: 잘못된 명령은 상태를 바꾸지 않고 거부 이벤트를 남긴다
**Verification:** `npm test -- turn`
**Dependencies:** T2, T3
**Files:** `src/core/create-game.ts`, `src/core/turn.ts`, `src/core/commands.ts`, `tests/core/turn.test.ts`
**Scope:** M

### T8: 상태 직렬화
**Description:** `serialize(state)`와 `deserialize(json)`을 만든다. 스키마 버전 필드를 두고 zod로 검증한다. IndexedDB는 7단계에서 정식화한다.
**Acceptance criteria:**
- [x] 10턴 진행 → 직렬화 → 역직렬화 → 10턴 더 진행한 결과가, 직렬화 없이 20턴 진행한 결과와 같다
- [x] 버전이 다르거나 손상된 세이브는 명확한 에러를 낸다
**Verification:** `npm test -- serialize`
**Dependencies:** T7
**Files:** `src/core/serialize.ts`, `tests/core/serialize.test.ts`
**Scope:** S

### T9: 헤드리스 sim 러너와 최소 UI
**Description:**
- `npm run sim -- --seed 42 --turns 36`이 요약(턴, 진영별 거점 수, 처리 시간)을 출력한다.
- UI 첫 버전은 세 화면이다.
  - 새 게임 화면: 지역 → 트레이너 → 성별 → 판 길이
  - 지도 화면: 거점 목록과 연결, 단순 표기
  - "다음 달" 버튼
**Acceptance criteria:**
- [x] sim이 Node에서 브라우저 API 없이 실행된다
- [x] UI에서 새 게임을 시작하고 3턴을 진행할 수 있다
**Verification:** `npm run sim -- --seed 1 --turns 36`, 브라우저 수동 확인
**Dependencies:** T6, T7, T8
**Files:** `scripts/sim.ts`, `src/ui/screens/NewGame.tsx`, `src/ui/screens/MapView.tsx`, `src/ui/store.ts`
**Scope:** M

## Checkpoint 1 — Foundation
- [x] 공통 검증 명령 통과
- [x] sim 36턴 결정성 확인
- [ ] **head 세션에 보고 후 승인받고 Phase 2 진행** (거점과 수도 표, 콘텐츠 생성 통계 포함)

---

## Phase 2: Economy & Roster

### T10: 자원 수입과 열매 유지비
**Description:** 거점별 월 생산(공통 3종 + 지역 특산)을 계산한다. 안정도 보정 훅을 둔다(지금은 70 고정). 포켓몬 수에 비례한 열매 유지비를 빼고, 열매가 부족하면 이벤트를 남긴다.
**Acceptance criteria:**
- [x] 자원은 절대 음수가 되지 않는다(시뮬레이션 불변식)
- [x] 특산 자원은 그 지역 거점에서만 생산된다
**Verification:** `npm test -- economy`
**Dependencies:** Checkpoint 1
**Files:** `src/systems/economy/income.ts`, `tests/systems/economy.test.ts`, `content/balance.json`
**Scope:** S

### T11: 수도 건물
**Description:** 7종 건물(포켓몬센터, 열매밭, 프렌들리숍, 훈련장, 방어 시설, 연구 시설, 교류 시설)을 수도에만 짓는다. 레벨은 1~5이고, 레벨업에 자원을 쓴다. 배지 수에 따라 해금된다(SPEC 초안 표). 효과는 인터페이스만 두고, 각 시스템이 레벨을 읽는다. UI 건물 패널을 만든다.
**Acceptance criteria:**
- [x] 해금 전 건설, 자원 부족, 레벨 6은 명령이 거부된다
- [x] 건물 레벨이 직렬화 왕복 후 유지된다
**Verification:** `npm test -- buildings`, UI에서 건설·업그레이드 확인
**Dependencies:** T10
**Files:** `src/systems/economy/buildings.ts`, `tests/systems/buildings.test.ts`, `src/ui/panels/Buildings.tsx`
**Scope:** M

### T12: 포켓몬 개체와 능력치
**Description:** 포켓몬 개체(`id`, 종, 레벨, 경험치, 현재 HP, 진화 단계)와 능력치 계산(원작 공식을 단순화, 개체값·노력치 고정)을 만든다. 보유 상한(40 + 배지×2)을 적용한다. 게임을 시작할 때 트레이너의 시작 포켓몬을 지급하고, 선택형 스타팅도 처리한다.
**Acceptance criteria:**
- [x] Lv50 리자몽의 능력치가 원작 계산과 ±5% 안이다(테스트 기준값을 명시)
- [x] 상한을 넘으면 포획이 거부되거나 방출을 고르게 하는 이벤트가 나온다
**Verification:** `npm test -- roster`
**Dependencies:** Checkpoint 1
**Files:** `src/systems/roster/pokemon.ts`, `src/systems/roster/stats.ts`, `tests/systems/roster.test.ts`
**Scope:** M

### T13: 포획
**Description:** 지배 중인 거점의 출현표에서 월 3회 랜덤 조우를 만든다(진영 전체 기준). 야생 레벨은 기본 레벨 + 경과 개월 × 1.2다. 포획 확률은 종의 포획률 × 볼 보정이다. 확정 포획 이벤트는 월간 이벤트 풀에서 약 15%로 발생한다. 명령은 포획 시도와 넘기기 두 가지다. UI는 조우 모달이다.
**Acceptance criteria:**
- [x] 같은 시드에서 조우 결과가 재현된다
- [x] 시드 1000개 통계로 볼 보정과 포획률의 방향성을 검증한다
- [x] 몬스터볼을 쓰고, 부족하면 거부된다
**Verification:** `npm test -- capture`, UI에서 조우와 포획 확인
**Dependencies:** T10, T12
**Files:** `src/systems/roster/capture.ts`, `tests/systems/capture.test.ts`, `src/ui/modals/Encounter.tsx`
**Scope:** M

### T14: 경험치·레벨·진화
**Description:** 원작 경험치 그룹 곡선으로 레벨업한다. 레벨에 도달하면 진화하고, 진화하면 대표 기술이 갱신된다. 돌 진화는 진화의 돌을 쓰고, 돌이 없으면 고비용 대체 경로를 쓴다. 교환 진화는 교류 시설로 대체한다.
**Acceptance criteria:**
- [x] 파이리 → 리자드(Lv16) → 리자몽(Lv36), 기술 변경 테스트
- [x] 돌 진화와 교류 시설 진화가 각각 동작하고, 조건이 안 되면 거부된다
**Verification:** `npm test -- evolution`
**Dependencies:** T12, T11
**Files:** `src/systems/roster/exp.ts`, `src/systems/roster/evolution.ts`, `tests/systems/evolution.test.ts`
**Scope:** M

### T15: 체력 지속·회복과 훈련
**Description:** HP는 다음 달로 이어진다. 월 회복은 25%이고, 포켓몬센터 레벨에 따라 추가 회복한다. 기절한 포켓몬은 다음 달 출전할 수 없다. 훈련장 레벨에 따라 출전하지 않은 포켓몬도 경험치를 받는다. sim으로 레벨 속도를 측정한다.
**Acceptance criteria:**
- [x] 회복량이 건물 레벨에 따라 증가한다
- [x] sim 리포트에 "주력 포켓몬 평균 레벨 추이"가 나온다. SPEC 목표(첫해 4~6월에 Lv36)와 비교한 값을 보고한다(밸런스 조정은 head와 협의)
**Verification:** `npm test -- recovery`, `npm run sim -- --seed 1 --turns 36 --report levels`
**Dependencies:** T14
**Files:** `src/systems/roster/recovery.ts`, `src/systems/roster/training.ts`, `scripts/sim.ts`
**Scope:** S

### C1: 체육관 도시 거점 추가 (SPEC-start-and-league A1)
**Description:** 체육관 도시를 거점으로 추가한다(관동 연분홍시티·홍련섬, 성도 진청시티·황토마을·검은먹시티, 호연 무로마을·용암마을·이끼시티·루네시티). 간선과 출현표는 원작 지리를 따른다. 트레이너 시작 거점(`startNodeId`)을 표대로 채우고, 마적은 용암마을로 한다.
**Acceptance criteria:**
- [x] 관동 9, 성도 10, 호연 11 거점이 스키마와 연결성 테스트를 통과한다
- [x] 모든 거점에 출현표가 있다(최소 3종)
- [x] 트레이너 7명의 시작 거점이 델타 기획서 표와 같다. 건물은 시작 거점, 수도는 그대로다
**Verification:** `npm test -- regions`
**Dependencies:** T15
**Files:** `content/regions/*.json`, `content/encounter-map.json`, `content/generated/encounters.json`, `content/trainers/*.json`, `tests/content/regions.test.ts`

## Checkpoint 2 — Economy & Roster
- [x] 공통 검증 명령 통과, 시뮬레이션 불변식(자원 ≥ 0, 상한 준수) 통과
- [x] 레벨 속도 리포트 첨부
- [ ] **head 세션에 보고 후 승인받고 Phase 3 진행**

---

## Phase 3: Battle & Battle View

### E1: 특수 조건 진화 — 함께한 기간 방식 (SPEC 해결된 질문 9)
**Description:** 친밀도·시간대·기술 조건 진화 26건을 월 처리에서 자동 판정한다. 포켓몬 개체에 획득 턴(`acquiredTurn`)을 기록한다. 친밀도 = 보유 개월 ≥ max(최소, 기본 − 연구 시설 레벨 × 단축) + 레벨 기본값. 시간대 = 달 홀짝. 기술·지닌 도구·동료 종 조건 = 레벨로 대체. 수치는 `balance.evolution`.
**Acceptance criteria:**
- [x] 연구 시설 Lv0/Lv3/Lv5에서 골뱃→크로뱃 시점이 계산값과 같다
- [x] 이브이→에브이/블래키가 달 홀짝으로 갈린다
- [x] 기술·도구 조건은 레벨 대체, 토중몬→껍질몬(shed)은 지원하지 않음
**Verification:** `npm test -- special-evolution`
**Dependencies:** Checkpoint 2
**Files:** `scripts/content-build/species.ts`, `content/generated/species.json`, `src/systems/roster/special-evolution.ts`, `tests/systems/special-evolution.test.ts`

### T16: 전투 계약 (`spec/SPEC-battle.md` 초안)
**Description:** 다음 내용을 기획서 초안과 TypeScript 타입으로 작성한다.
- 격자 크기, 진영 칸, 틱 속도
- `BattleSetup`: 부대, 진형, 역할, 작전, 지휘관
- `BattleLog`: 틱별 이동, 기술 사용, 데미지, 기절, 종료
- 타깃팅 규칙, 이동 규칙, 범위기 판정, 종료 조건(전멸 또는 시간 제한)
**Acceptance criteria:**
- [x] 문서와 `src/systems/battle/types.ts`가 일치한다
- [x] **head 세션 검토와 승인 후에만 T17 이후를 진행한다**
**Verification:** head 승인
**Dependencies:** Checkpoint 2
**Files:** `spec/SPEC-battle.md`, `src/systems/battle/types.ts`
**Scope:** S

### T17: 타입 상성표와 데미지 공식
**Description:** 18타입 상성표와 SPEC의 데미지 공식을 만든다. 공식에는 자속 보정, 역할·작전 보정, 지휘관 보정, 난수를 넣는다.
**Acceptance criteria:**
- [x] 상성 테스트: 이중 타입 4배, 무효 0배
- [x] 기준 케이스 3개의 데미지 범위가 손계산과 같다
**Verification:** `npm test -- damage`
**Dependencies:** T16
**Files:** `src/systems/battle/type-chart.ts`, `src/systems/battle/damage.ts`, `tests/systems/battle/damage.test.ts`
**Scope:** S

### T18: 격자 틱 시뮬레이션
**Description:** `simulateBattle(setup, rng)`가 `BattleLog`를 반환한다. 다음을 구현한다.
- 이동: 사거리 안 적에게 접근
- 타깃팅: 역할별
- 쿨타임, 범위기
- 작전: 체력 보존이면 HP 30% 미만에서 후퇴
- 종료 조건
**Acceptance criteria:**
- [x] 결정적이다(같은 setup과 시드면 같은 로그)
- [x] 10:10 1회 계산이 50ms 미만이다(노트북 기준, 벤치 테스트 포함)
- [x] 근접기는 인접해야 쓰고, 원거리기는 사거리 안에서 쓴다는 규칙 테스트가 있다
- [x] 무한 루프가 없다(시간 제한 틱 상한)
**Verification:** `npm test -- battle`, `npm run sim -- --battle-bench`
**Dependencies:** T17
**Files:** `src/systems/battle/simulate.ts`, `src/systems/battle/grid.ts`, `src/systems/battle/targeting.ts`, `tests/systems/battle/simulate.test.ts`
**Scope:** L → 내부에서 이동·타깃팅·쿨타임 순으로 커밋을 나눌 것

### T19: 전투 결과 반영과 모의 전투
**Description:** 전투가 끝나면 HP를 그대로 남기고(지속), 경험치를 지급하고, 세계 긴장도 카운터(전투 수, 기절 수)를 누적한다. 개발용 명령 "모의 전투"(샘플 적 부대)를 추가한다. 리그와 정복은 4단계에서 만든다.
**Acceptance criteria:**
- [x] 전투 후 HP와 경험치가 상태에 반영되고 직렬화 왕복이 된다
- [x] 긴장도 카운터가 증가한다(효과는 5단계)
**Verification:** `npm test -- battle-integration`
**Dependencies:** T18, T15
**Files:** `src/systems/battle/apply.ts`, `src/core/commands.ts`, `tests/systems/battle/apply.test.ts`
**Scope:** S

### T20: battle-view 기본
**Description:** PixiJS로 격자를 그리고, 스프라이트를 올린다(아군 후면, 적 정면). 스프라이트를 못 불러오면 아이콘으로 대체한다. `BattleLog`를 재생해 이동 트윈과 HP 바를 보여 준다. 재생 컨트롤은 1x/2x/4x, 일시정지, 건너뛰기다. 이 화면은 로그만 읽는다.
**Acceptance criteria:**
- [x] 10:10 로그를 끝까지 재생하면 최종 HP가 로그와 같다
- [x] 건너뛰면 즉시 결과 화면이 나온다
- [x] 내장 GPU 노트북에서 30fps 이상(FPS 표시 디버그 토글)
**Verification:** 브라우저 수동 확인, 로그 재생 단위 테스트(재생 상태 계산 부분)
**Dependencies:** T16 (T17~T19와 병렬 가능, 고정 로그 픽스처로 개발)
**Files:** `src/battle-view/BattleScene.ts`, `src/battle-view/playback.ts`, `src/battle-view/BattleView.tsx`, `tests/battle-view/playback.test.ts`
**Scope:** M

### T21: 타입별 기술 이펙트
**Description:** 이펙트를 직접 만든다. 근접(타격·베기), 투사체(타입 색 구체·빔), 범위(링·파동) 세 계열에 18타입 색상과 모양 변형을 입힌다. 파티클 수에 상한을 둔다.
**Acceptance criteria:**
- [x] 18타입 × 3계열 조합이 모두 표시된다(이펙트 갤러리 디버그 화면)
- [x] 동시 파티클 상한을 지킨다
**Verification:** 이펙트 갤러리에서 수동 확인
**Dependencies:** T20
**Files:** `src/battle-view/effects/*.ts`, `src/battle-view/EffectGallery.tsx`
**Scope:** M

### T22: 전투 전 화면과 데모 흐름
**Description:** 보유 포켓몬 중 최대 10마리를 고르고(같은 종 여러 마리 허용), 격자 진형에 배치하고, 역할(돌격/유지/후방)과 작전을 고른다. 이어서 모의 전투 → 연출 재생 → 결과 요약(HP와 경험치 변화)으로 이어지는 데모 흐름을 만든다. Playwright 스모크 테스트를 만든다.
**Acceptance criteria:**
- [x] 새 게임부터 전투 결과까지 UI만으로 완주할 수 있다
- [x] `npm run test:e2e`가 통과한다(--trace off)
**Verification:** `npm run test:e2e`, 수동 플레이
**Dependencies:** T19, T21
**Files:** `src/ui/screens/PreBattle.tsx`, `src/ui/screens/BattleResult.tsx`, `e2e/demo.spec.ts`
**Scope:** M

## Checkpoint 3 — 플레이 가능한 전투 데모
- [x] 공통 검증 명령과 E2E 통과
- [x] 성능 기준(10:10 계산 50ms 미만, 재생 30fps 이상) 측정값 보고
- [ ] **head 세션에 보고하고 멈춘다.** head가 리뷰 세션 검토를 진행한 뒤 4단계 계획을 세운다

---

## Phase 4: 델타 반영 + 리그 + 정복
Source: `tasks/plan-phase4.md`(head), `spec/SPEC-delta-balance-capture.md`, `spec/SPEC-start-and-league.md`, `docs/design/04-league-draft.md`

### Phase 4A: 델타 반영
- [x] D1 경험치 = 쓰러뜨린 유닛만, 쓰러뜨린 수에 비례(막타) / 시작 Lv10 / Lv30 미만 상한 +8
- [x] D2 사거리 대역별 데미지 배율(근 1.5 / 중 1.15 / 장 0.85) + 근접 이동 보정 제거
- [x] D3 스피드 구간별 이동 칸 수(1/2/3칸) + 여러 칸 이동의 결정성
- [x] D4 물리형·특수형 판정 + 기술 표 타입×단계×{물리, 특수} + 종별 대표기 덮어쓰기 초안 목록
- [x] D5 포획: 거점마다 월 1회, 거점 레벨(1~3), 포획률 보정 공식, 프렌들리숍 포획률 상승, 볼 수급 축소 + sim 수급 리포트
- [x] Checkpoint 4A → head 보고 (보고 후 계속 진행)

### Phase 4B: 리그
- [x] L1 리그 콘텐츠 스키마·데이터(체육관·단계별 엔트리·사천왕·트레이너별 챔피언, 포켓몬명 대조)
- [x] L2 본대 위치와 이동(월 1칸, 지역 내부 수로 포함, UI 표시)
- [x] L3 관장 도전 명령(인접 거점, 월 1회, 단계 엔트리, 리그 6:6, 보상·패널티, 휘웅 등화 자동 클리어, 배지 효과)
- [x] L4 사천왕 연전 → 챔피언(HP 이어짐, 트레이너별 챔피언, 침공 자격, 사천왕 클리어 훅)
- [x] L5 리그 UI(체육관 목록·사유, 진행 표시, 조우·보유 포켓몬 정보)
- [x] Checkpoint 4B → head 보고 후 멈춤 (보고함, 승인 대기)

### Phase 4C: 정복
- [x] C1 부대(상한 2/3/4, 편성, 위치·이동, 해로, 호연 특성)
- [x] C2 침공 전투(자격, 주둔 부대 또는 수비대, 방어 보정, 소유권 변경, 비챔피언 침공 이벤트)
- [x] C3 승패 판정(수도 3턴, 정복 승리, 기한 점수, 결과 화면)
- [x] C4 정복 UI와 소식지
- [x] C5 진형 UX(드래그 배치, 스프라이트, 역할 추천 배치, 상성 문구, 화면 크기)
- [x] Checkpoint 4C → head 보고 후 멈춤

### RF: 리뷰 수정 묶음 (REVIEW AGENT Phase 1~3 리뷰 → head 지시)
- [x] RF1 (I1) 전투 화면을 창 높이·리사이즈에 맞춤(1280×720·1366×768에서 재생 컨트롤이 보임), HiDPI
- [x] RF2 (I2) 세이브 불러오기 콘텐츠·불변식 교차 검증 + 악성 세이브 테스트
- [x] RF3 (I3) 살아남은 변이 7개를 잡는 테스트, RNG를 소비하는 세이브 왕복 테스트
- [x] RF4 (I4) 분기 진화: 개체 숨은 값 variant(0~1), 배루키 공/방 비교, 개무소·성별 조건 variant, 기타 detail 목록 보고
- [x] RF5 (I5) 방출 확인 단계
- [x] RF6 (I6) 진형 격자 접근성(버튼 역할, aria-pressed), 비활성 사유 한국어 표시 공용화
- [x] Nit 처리: N3·N6·N10·N11·N12·N14·N15 완료, 남은 N1·N2·N4·N5·N7·N8·N9·N13은 보고서에 목록
- [x] RF 보충 보고 (head)

### 델타: 경험치 재정의 · 성별 · 엔트리 (`spec/SPEC-delta-exp-gender.md`)
- [x] 경험치: 출전 전원, 쓰러뜨린 적 수 × 1레벨 분량 × 레벨차 보정, 상한 유지, participantShare·따라잡기·막타제 제거 (+SPEC-battle §10, N4 문구 통일)
- [x] 성별: 원작 gender_rate, 시드로 결정, 조우·보유 UI 표시, 성별 진화, 배루키 무작위(variant), schemaVersion 6 + v5 세이브 마이그레이션
- [x] 실버 판 챔피언 엔트리 + 이로치(`shiny`), 대표기 야돈 염동력·꼬마돌 돌떨구기, 사천왕 48~54·챔피언 54~60
- [x] sim 레벨 리포트 재측정 → head 요약
- [x] 껍질몬: 토중몬 Lv20 진화 시 빈자리·몬스터볼 1개로 껍질몬 추가 (head 지시)

### 델타: 레벨 상한 · 기술표 확정 · 파트너 피카츄 (`spec/SPEC-delta-partner-moves.md`)
- [x] §1 레벨 상한 3구간 (+8 / +5 / Lv50 이상 +3)
- [x] §2 확정 기술표 반영(102칸 PokeAPI 일치, 문서 수정 불필요), 고드름떨구기·폴터가이스트 비접촉
- [x] §3 파트너 피카츄(별도 종, 진화 없음, 10만볼트 → 챔피언 시 볼트태클 돌진·무적·쿨타임 ÷1.5, dash 로그·연출)
- [x] §4 쿨타임 대역 B안 구현(사용자 결정): 쿨타임 0.85/1.0/1.15 + 데미지 1.4/1.2/0.72, 재측정은 Checkpoint 4C 보고에
- [x] 아보·야돈·꼬마돌 대표기 덮어쓰기 삭제(사용자 의도)
- [x] §5 아이스크 표기 확인(데이터·UI는 이미 PokeAPI ko)

### CX: Codex 리뷰 · 사용자 결정 수정 묶음
- [x] CX1 휘웅·봄이 패널티 면제는 관장 도전에만(사천왕·챔피언 실패는 패널티)
- [x] CX2 볼트태클 무적 플래그 제거, 돌진+명중 한 행동으로 테스트 고정
- [x] CX3 세이브 수치 상한(1e9 등) + 경험치·레벨 일치 검증
- [x] CX4 수비대 레벨 비율 1.0, sim 5 seed 재측정(0.9 / 1.0 / 1.1)
- [x] CX5 도감 기록(schemaVersion 8), 점수 반영, UI 표시
- [x] CX6 판 길이별 경험치 배율 knob

## Phase 5 (분란·봉기 + 트레이너) — `tasks/plan-phase5.md`, 핸드오프 #05
### 5A 안정도와 반란
- [x] U-1 안정도 모델(진영 × 지역)과 월간 변화, 생산 −25%(50 미만), 스키마 증가
- [x] U-2 반란군 생성·점거·진압(데이터 구동, 비주기 판 관동 저항군, 호연 마적/아강 교체)
- [x] U-3 거점 이탈(10 미만, 수도 제외), 반란군 거점 생산 중단과 탈환
- [x] U-4 점수에 평균 안정도, UI 게이지·경고·소식지
- [x] Checkpoint 5A 보고(반란 빈도, 점령지 유지)
### 5B 긴장도와 봉기
- [x] B-1 긴장도 누적과 UI
- [x] B-2 소봉기
- [x] B-3 대봉기, 전설 등록부
- [x] B-4 봉기 중 휴전, 소식지
- [x] Checkpoint 5B 보고
### 5C 트레이너
- [x] R-1 능력 7종 데이터 구동
- [x] R-2 특수 보스 NPC(엔트리 초안 → 04-league-draft)
- [x] R-3 퀘스트 엔진(7개, 강제 이벤트, 구슬, 연구 시설 Lv3)
- [x] R-4 전설 고유성, 전설 투입 긴장도, 레드 챔피언 보상
- [x] R-5 퀘스트 UI·소식지
- [x] R-6 AI 최소 대응
- [x] Checkpoint 5C 보고 후 멈춤

### P5R: Codex 리뷰 #2 + 사용자 결정 2
- [x] R1 자기 아지트를 탈환해도 승리 부대가 해산되지 않는다 (probe: retained true)
- [x] R2 아지트를 거점별로 기록한다(pending/active/cleared). 목표 거점을 남이 가졌으면 대체 거점을 쓰거나 매월 재시도한다. 소유자가 실제로 진압해야 단계가 끝난다. schema v12, migrateV11 추가
- [x] R3 반란군과 소봉기는 이미 세력이 있는 거점을 고르지 않는다(거점당 세력 1)
- [x] R4 퀘스트 세이브 검증: 지난 단계마다 증거, 보스·아이템 소속, 보상 등록부를 확인한다. 악성 세이브 테스트 추가
- [x] R5 봉기 진압 시 긴장도 −40. 72개월 8시드 재측정
- [x] R6 특수 보스 최종 엔트리와 고정 진형(row/y). 리그 격자 12×6, 배치 3열. 04-league-draft 갱신
- [x] N1 중복된 성능 테스트 제거 · N2 휘웅의 면제·자동 통과를 능력 데이터로 옮김
- [x] 성능 원인 분석(war 벤치 최댓값)

## Phase 6 (AI 진영) — `tasks/plan-phase6.md`, 핸드오프 #07
### 6A 기반
- [x] AI-3 진형·역할 자동 배치(A4, `systems/battle/formation.ts`): 추천 배치·AI·수비 부대가 같이 쓴다. NPC는 row가 역할을 정한다
- [x] AI-1 골격(`ai/plan.ts`): 영역별 후보 → 하한 후 가중 선택, 영역 상한·돈 몫(A7a), 결정성, 1턴 AI 시간·영역 분포 sim 리포트
- [x] AI-2 전력 평가와 모의 1회(`ai/strength.ts`), `npm run sim -- --ai-accuracy`
- [x] Checkpoint 6A 보고
### 6B 행동
- [x] AI-4 경제(`ai/domains/economy.ts`) · AI-5 전력(`power.ts`) · AI-6 리그(`league.ts`) · AI-7 군사(`military.ts`, 봉기 진압 검증 포함) · AI-8 퀘스트(`quest.ts`)
- [x] AI-9 성향 가중치(`balance.ai.trainerWeights`) + A7a 하한·상한·돈 몫 · A7b 연패 억제(로그 기반, 리그는 전투 단위) · A7c 수확 체감 · A7d `npm run sim -- --seeds 10`
- [x] 결정 반영: 중열 근접 = assault, 중열 원거리 = hold (`balance.battle.formationRoles`)
- [x] Checkpoint 6B 보고 후 멈춤

## Phase 7 — `tasks/plan-phase7.md`
### 7R Codex 리뷰 #3
- [x] CR1 AI 침공 예측은 정찰과 같은 공개 모델(`scoutDefenders`, `scoutedInvasionSetup`: 종·레벨·배치, HP 만량). 상대 HP 불변 테스트
- [x] CR2 결정 = 예산·A7d 단위로 명시, trace에 실제 명령 수 기록, 리포트에 명령 분포 병기. 원치 않는 조우는 넘기기 명령 없이 만료
- [x] CR3 훈련장 체감 면제 제거(연구 시설 퀘스트만 면제), 보강은 우선순위로만
- [x] AI 휴전 통합 테스트(Codex 변이 생존 지점)
### 7A 플레이테스트 규칙 (`spec/SPEC-delta-playtest1.md`)
- [x] P1 열린 거점에서만 포획(`openNodes`)
- [x] P2 야생 레벨 = 주력 평균 + 편차(꼬리), 그 레벨의 진화형(`wildForm`)
- [x] P3 본대 → 기본 부대, 부대별 체육관·보스 도전(`league.tries`, `squad.challengedTurn`), schema v13 + 마이그레이션, AI는 1부대를 리그 부대로
- [x] P4 상성 배율 압축 2/1.5/1/0.75/0.5/0.25 + 벤치·예측 재측정
- [x] Checkpoint 7A 보고
### 7B 저장
- [x] S1 IndexedDB 자동 저장(월말, 슬롯 3개, 새 게임은 빈 슬롯 또는 가장 오래된 슬롯), 이어하기·삭제, 실패 경고
- [x] S2 내보내기(JSON 파일)·불러오기(`loadGame` 경로), 한국어 오류
- [x] S3 E2E: 새로고침 후 이어하기, 내보내기 → 불러오기 왕복, 깨진 파일 안내
### 7C 지도 중심 UI (`docs/design/07-playtest-1.md`)
- [x] M1 지도 메인: 거점 좌표(콘텐츠), 자체 SVG(지역 윤곽 = 거점 볼록 껍질), 육로·수로·해로, 수도·항구·체육관·닫힌 거점·반란·봉기·아지트 아이콘
- [x] M2 지도 위 부대, 선택 시 이동(초록)·침공(빨강) 하이라이트, 거점 카드의 행동(이동·침공·체육관·보스·정찰)
- [x] M3 긴장도·안정도 오버레이, 체육관 카드(관장·타입·엔트리 스프라이트·레벨)
- [x] M4 레이아웃: 지도 + 거점 카드, 부대 바, 탭(부대·포켓몬·조우·건물·리그·퀘스트·소식지), 카드 그리드
- [x] M5 건물 카드(지금·다음 효과), 자원 용도·월 수지·열매 부족 경고
- [x] M6 조우 카드(거점별, 촘촘한 버튼)
- [x] M7 지역 선택 카드(미니 지도·특성), 트레이너 엠블럼(자체 SVG), 스타팅 스프라이트 카드·애니메이션, 스프라이트 여백 정리, 아군·적 표식(목록·전투)
- [x] M8 키보드 거점 선택(Tab·Enter), 탭 화살표 키, 1280×720~1920×1080, 다크 모드 토큰
- [x] Checkpoint 7 보고(스크린샷 `docs/screenshots/phase7/`) 후 멈춤

## Phase 8 — `tasks/plan-phase8.md` (8X는 사용자 승인 전이라 하지 않음)
### 8R Codex 리뷰 #4
- [x] 닫힌 거점의 기존 조우: 포획 명령이 열림을 다시 검사, 월말 소유권 확정 후 조우 정리(`pruneEncounters`)
- [x] 자동 저장은 트랜잭션 complete 후 성공, abort/error는 실패
- [x] IndexedDB 열기 실패 → 메모리 저장 전환(`withFallback`) + "이 탭에서만 저장" 안내, 읽기·삭제 실패 한국어 안내
- [x] 가져오기: 파일 크기 8MB·중첩 32단계 상한(파싱 전), 읽기 예외 한국어 안내
- [x] 다크 모드 경고색 대비(≥4.5:1)
### 8A 규칙
- [x] E 종족당 물리/특수 하나(공격 ≥ 특공 → 물리), `styleRatio` 제거
- [x] B 진화 데이터: 다른 폼(리전폼) 전용 진화 조건 제외(`baseFormDetails`). 고친 것 모래두지→고지 Lv22, 찌리리공→붐볼 Lv30. 리전폼 섞인 계통 전수 점검 테스트
- [x] L 사천왕 개별 도전(순서 자유, 부대당 월 1회·같은 사천왕 월 1회, 위치 무관, 격파 유지) → 4명 격파 시 챔피언 단독 전투. `eliteFourBeaten`, 세이브 v14(`migrateV13`), AI는 부대×상대 단일 전투 예측(체육관과 같은 방식), `leagueTraining`·`challengesPerMonth` 제거. sim 10시드 36개월: 사천왕 통과 0/30 → 7/30
- [x] C 수도 3턴 미탈환 → 패배 + 수도 보유 진영이 남은 거점 전부 흡수(`absorb`, `region-absorbed` 소식). 반란·봉기는 그대로 두고 상대만 새 주인으로, 아지트는 그대로. 새 지역 안정도는 점령지 시작값
- [x] U 봉기 휴전: 시작 후 `truceMonths`(3)개월까지만, 봉기 지역과 맞닿은 지역 진영끼리만(`truceBetween`). 부대가 닿을 수 있는 거점에만 생성(`reachable`), AI는 옆에 자기 거점이 없는 봉기를 목표에서 뺌. 세력에 `since`(v14 마이그레이션은 id에서 추출). sim 72개월 10시드: 봉기 서 있는 달 중 침공 없는 달 53/99 → 27/124, 최악 판 18 → 6
- [x] W 원티드: 열린 거점마다 그 거점 출현표의 종 최대 `wantedMax`(3)종, 조우 추첨 가중치 ×`wantedWeight`(3). `set-wanted` 명령, `faction.wanted`(v14), AI는 사용 안 함. 1500시드 분포 테스트
- [x] T 훈련 슬롯: 훈련장 레벨 × 2(최대 10), 배정 포켓몬만 매달 다음 레벨 경험치의 effect(0.5~1.3, balance) 획득, 부대에서 빠지고 전투 불가(부대에 넣으면 훈련 해제), 그달 싸운 포켓몬은 배정 불가, 대기 훈련 제거. `set-training`, `faction.training`(v14). AI는 부대 밖 가장 강한 포켓몬을 배정. sim 36개월: 사천왕 통과 7/30 → 3/30, 침공 있는 판 8 → 2 (대기 훈련 제거 영향, 밸런스 결정 필요)
### 8B UI
- [x] A 포켓몬·부대 한 화면(`Army`): 부대·훈련·대기 칸 드래그 편성(카드 “배치” 목록이 키보드 대안), 정렬(레벨·도감·이름), 추천 편성(`recommendSquad`: 레벨 − 같은 타입 겹침 × 5), 카드 행(이름·성별·Lv·HP / 타입 마크 기술 위력 / 진화), 일괄 방출(선택 → 확인)
- [x] B 지도 위 부대 = 부대 최고 레벨 포켓몬 스프라이트(진영색 테두리, 거점당 3개 + 나머지 수), 부대 조작 바를 지도 오른쪽 위로. 원작 지도 배경은 이미지 승인 대기(제안 보냄)
- [x] C 거점 카드: 출현 포켓몬·확률(원티드 반영, `encounterOdds`), 닫힌 거점은 레벨 올리기 불가(규칙+사유), 열린 내 거점에서 원티드 ★ 최대 3종 선택
- [x] D 포획 화면: 지역별 구분 → 거점 블록 가로 흐름(창 크기에 따라 줄바꿈), 스프라이트 아래 타입 마크
- [x] E 큰 사건 연출 모달(`highlights` + `EventModal`): 전설 획득, 챔피언·사천왕, 배지, 퀘스트 완료, 봉기 발생·진압, 수도 함락·탈환, 지역 흡수. 하나씩 확인, 불러온 게임은 이전 사건을 띄우지 않음. 미리보기 `?debug=modal`
- [x] F 전투 준비: 상대 패널(트레이너 그림 자리·상대 스프라이트·레벨), 첫 진형은 상대 상성·레벨 기준 추천(`pickTeam`+`ordersFor`), 출전 선택 스프라이트 격자(누르면 편성, 정렬, HP 막대·타입 마크), 진형 옆 실시간 멤버 목록에서 역할·빼기. 사천왕 문구 단일 전투로
- [x] 트레이너·관장 이미지 연결 구조: `content/assets-sources.json`(이름 → showdown slug 제안, URL은 head 승인 전 null) + `TrainerPortrait` 대체 엠블럼. 지역 지도 배경도 같은 파일(`regionMapImage`), 승인 후 URL 채움
- [x] Checkpoint 8 → 스크린샷과 함께 보고하고 멈춤 (`docs/screenshots/phase8/`, 보고함)
- [x] 이미지 연결(head 승인): 트레이너·관장·사천왕·챔피언·보스 = Showdown 트레이너 스프라이트 핫링크(41명), 지역 지도 = Bulbagarden Archives `Special:FilePath` 핫링크를 지역 안 반투명 배경으로. 실패 시 엠블럼/SVG. 컨테이너에서 두 호스트 차단 → 사용자 브라우저 확인 필요

## Phase 9 — `tasks/plan-phase9.md` (규칙 `spec/SPEC-delta-playtest3.md`)
### 9R Codex 리뷰 #5
- [x] 수도 흡수: 몰락 진영을 향한 모든 세력(주인 없는 반란 거점·아지트 포함)이 새 소유자를 향함, 몰락 진영의 활성 아지트 기록은 대기로, 패배 진영 퀘스트 중지. 새 소유자가 물려받은 아지트 진압 가능
- [x] 봉기 도달 가능성: 실제 부대 위치에서 자기 거점(세력 없는 곳)만 밟아 인접 거점에 닿는지 BFS, 대봉기는 함께 점거될 거점을 막은 상태로 검사. 해안시티 고립 재현 테스트
- [x] 이벤트 모달: body 포털 + 앱 `inert`, Tab/Shift+Tab 순환, 어디서든 Esc, 다음 사건마다 확인 버튼 포커스, 마지막 사건 닫으면 원래 위치로 포커스 복귀(e2e)
- [x] sim `--seeds 10` 종료 1: 원인은 "모든 판에 침공" 판정 실패(AI 성장이 느려 7판 무침공). D1 노말 배율 뒤 10/10판 침공, 종료 0
- [x] 다크 대비: 8B 표면을 테마 토큰(--soft/--train-bg/--wanted-bg/--hot-bg/--wanted-mark)으로, 두 테마 모두 본문·보조 글자 4.5:1 이상(CSS 대비 테스트)
### 9A 규칙·AI
- [x] D3 훈련 따라잡기: 주력(자신 제외 상위 6) 평균 아래면 (평균까지 남은 경험치) ÷ (catchUpTurns[훈련장 Lv] − 배정 후 경과 턴) → Lv1 10턴·Lv3 5턴·Lv5 3턴 도달, 평균 이상은 effect(0.2~0.4) 느린 성장. `trainingSince`
- [x] D1 난이도 장치: `game.difficulty`(새 게임 선택, 기본 노말), AI 포켓몬 경험치 × `difficulty.aiExp`(전투·훈련·이상한사탕 모두 gainExp 경유). 세이브 v15(`migrateV14`)
- [x] D4 원거리 배율 0.72 → 0.8: 물리 전용 승률 63.5% → 53.0% (0.85 47.0%, 0.9 49.0%, 0.95 34.0%)
- [x] D2 AI 방어: 위협 거점(침공 가능한 적 부대의 인접·항해 목표, 수도 우선)에 남는 부대 이동·주둔 유지, 자기 지역 탈환·인접 적 부대 역공은 방어 임계값 0.45, 수도 위기 시 urgent로 군사 상한 예외. sim: 잃은 거점 111 중 3개월 안 탈환 시도·성공 22(20%), 수도 함락 16 → 탈환 3, 패배 4
- [x] D1 배율 역산(AI끼리 sim, 10시드): 17턴 AI 주력 평균 ×1 29.8(53%) → 이지 1.7 40.5(72%), 노말 2.25 50.2(90%), 하드 2.8 58.1(104%) — 플레이어 기준 Lv56
### 9B 전투 재미 검증
- [x] X1 진형·작전 A/B 벤치(`--formation-bench`, 공통 난수): 추천 진형 = 무작위와 차이 없음, 전원 후방 +17.7pt·역할 반전 +12pt, 체력 보존 −25pt. 리포트 `docs/reports/2026-12-04-x1-formation-bench.md`
- [x] X2 전투 결과 해설: 결과 화면 "결정적 요인" 3줄(`battleFactors`: 최다 피해·격파, 피해 흡수, 상성 우위 비율, 상대 에이스, 레벨 차, 후퇴, 시간 종료 중 영향 큰 순)
### 9C UI·이미지
- [x] D6 이미지 동봉 `public/assets/`: 트레이너 45개(Showdown, 디렉터리 목록으로 파일명 검증, 7개는 `-gen3` 판으로 교체, 휘웅=brendan·심향=ethan 매핑 정정, 주인공 남녀 추가), 공식 타입 아이콘 18개(PokeAPI sprites, 소드·실드). 지역 지도는 Bulbagarden이 자동 다운로드에 403 → 동봉 안 함(SVG 유지, head에 보고)
- [x] 첫 페이지 트레이너 카드에 남녀 그림, 타입 마크를 공식 아이콘으로(실패 시 칩)
- [x] 일괄 방출: 선택 모드에서 카드 아무 곳이나 눌러 선택/해제(선택 강조), 큰 체크박스(e2e)
- [x] 전투 준비 역할: 멤버 큰 카드 + ⚔️돌격·🛡️유지·🏹후방 아이콘 버튼(aria-pressed, 설명 툴팁, e2e)
- [x] 다크 모드 점검 중 발견: `.panel`·자원·지역·닫힌 거점·보스 카드·부대 바가 흰 배경 고정 → 테마 토큰으로(밝은 글자가 흰 바탕에 묻히던 문제)
- [x] Checkpoint 9 → 스크린샷 `docs/screenshots/phase9/` 보고하고 멈춤

## Phase 10 — `tasks/plan-phase10.md` (규칙 `spec/SPEC-delta-playtest4.md`)
### 10B 버그
- [x] B1 드래그 편성: 새 게임에서는 실제 드래그 정상(e2e) → 세이브 상태 의존으로 판단, 사용자 세이브 요청함. 대응: 불러올 때 부대·훈련 장부 자동 복구(`repairRoster`, 고친 내용 안내), 가득 찬 부대는 부대원 위에 놓으면 맞바꿈(`swapCommands`), 거절 사유를 화면 고정 알림으로. 회귀: 단위·세이브·e2e(드래그 3종, 알림 가시성)
- [x] B1 원인: 사용자 세이브 2개를 불러와도 Chromium(마우스)에서는 드래그 정상(현재·Checkpoint 9 빌드, dev·preview, 4개 화면 폭) → 세이브 상태가 아님. HTML5 드래그는 터치·일부 브라우저/웹뷰에서 발생하지 않음(터치 재현: 기존 코드 실패, e2e로 확인). 수정: 포인터 이벤트 드래그(`pointer-drag.ts`, 마우스·펜·터치 동일, 가장자리 자동 스크롤, 끌기 그림자, Esc 취소). 회귀: `e2e/drag-saves.spec.ts`(두 세이브 fixture: 마우스, 터치, 긴 목록 스크롤+맞바꿈)
### 10R Codex 리뷰 #6
- [x] 모달: 첫 렌더에서 복귀 대상 저장(모달 포커스 전), 마지막 사건 확인·Esc 뒤 원래 위치로, `?debug=modal` 여닫기 e2e
- [x] 대봉기: 후보를 넣을 때 앞서 고른 거점까지 최종 점거 집합 기준으로 다시 검사(재현 테스트, 수정 전 실패 확인)
- [x] 플래너: 상한 초과 시 긴급 후보만 실행(거절된 긴급 뒤 일반 후보 누수 차단, 테스트)
- [x] 방어 집계: 로그 순서 기준(상실 뒤 사건만), 수도 상실→탈환/패배 기간 분포. 재측정: 탈환 22 → 19건(17%), 수도 기간 1·2·3개월 = 1·1·5
- [x] X1: 시도별 대응 차이의 95% 구간, 리포트 정정(동등성 주장 철회)
- [x] X2: 실제 HP 감소(`realDamage`, 초과 피해 제외)
- [x] 다크 대비: 회색 고정 글자 → `--muted`, 수입 초록 `--pos` 테마 토큰, 대비 테스트에 고지·패널 보조·수입 추가
### 10A 규칙
- [x] X4 역할 효과(돌격 받는 0.85 / 유지 1.05·0.93 / 후방 1.15·1.15), 체력 보존 기준 0.15 + 후퇴 중 공격, 상대 맞춤 추천(`counterRoles`, 전투 준비 추천에 적용). X1 재측정: 전원 후방 −11.3/−6.3pt, 무작위 −7.0/−5.3pt, 체력 보존 −14.7/−11.7pt, 맞춤 추천 차이 미검출
- [x] E1 체육관·특수 보스: 출전 안 한 부대원은 출전 포켓몬 평균 경험치의 50%(`benchExpShare`, 배율 중복 없음)
### 10C UI
- [x] U6 원작 지역 지도(사용자 업로드 3장) 연결: 지도 지역 안 반투명 배경 + 첫 페이지 지역 카드, 출처 기록, PNG 테스트
- [x] U1 ⚙️ 설정(오른쪽 위, 첫 화면·게임 화면 같은 위치): 테마 시스템/라이트/다크, localStorage 저장(실패해도 동작), 명시 다크 규칙은 시스템 다크와 동일함을 테스트
- [x] U4 처음 설명(9장: 지도·자원·포켓몬·부대·훈련·조우·건물·리그·퀘스트·소식지·다음 달), 건너뛰기·이전·다음, 설정에서 다시 보기, 자원마다 “?” 설명(balance 수치)
- [x] U2 타입 표시: 공식 아이콘의 기호 부분만(글자 없이, CSS 잘라 보이기), aria-label·툴팁에 한국어 타입명, 2타입은 2행(`TypeMarks`)
- [x] U3 진화 조건: 이 게임 기준(`evolutionText`): Lv, 친밀도=보유 N개월(연구소 반영)+Lv15, 낮·밤=홀수/짝수 달, 기술·도구·파트너=Lv30, 돌=진화의 돌 1개 또는 1500₽(돌 이름 표기), 교류=교류 시설+500₽
- [x] U5 전투 결과: 가한·받은 피해 1~3위(실제 HP 감소)
- [x] Checkpoint 10 스크린샷 `docs/screenshots/phase10/` 1~8

## Phase 11 — 리뷰 #7 수정 + 다섯 번째 플레이테스트 (`tasks/plan-phase11.md`, `spec/SPEC-delta-playtest5.md`)
### 11R Codex 리뷰 #7
- [x] #7-1 포인터 드래그: 시작한 `pointerId`의 이동·떼기·취소만 처리(e2e: 다른 포인터를 떼도 확정 안 됨)
- [x] #7-2 가져오기·이어하기 복구 안내가 자동 저장 성공에 지워지지 않음(저장 실패만 덮어씀, e2e)
- [x] #7-3 설정에서 다시 연 튜토리얼: Esc·건너뛰기 후 설정 버튼으로 포커스 복귀(e2e). 다시 보기는 지도 화면에서만 표시
- [x] #7-4 작전 설명을 balance에서 생성(`battle-text.ts`): 체력 보존 "HP 15% 미만이면 뒤로 물러나며, 사거리 안의 적은 계속 공격"
- [x] #7-5 Nit 다크 대비 테스트 CRLF 정규화
- [x] #6 남은 항목: 실제 브라우저 모달 포커스 E2E는 `e2e/layout.spec.ts`(두 이벤트 연속, inert, Tab 가두기, Esc 후 복귀)로 Chromium에서 실행·통과
### 11A 첫 화면
- [x] T1 타이틀(전체 화면 로고 애니메이션, 아무 키·클릭으로 진행, 줄임 모션 존중, 설정에서 끄기) · [x] T2 지역 큰 카드(지도 배경 + Showdown 애니메이션 초전설 6종 동봉·출처 기록) · [x] T3 트레이너 카드 등장 애니메이션+능력 · [x] T4 고른 카드만 왼쪽으로 이동, 오른쪽에 주인공·스타팅·판 길이·난이도
### 11B 내부 화면
- [x] I1 튜토리얼 스포트라이트(해당 영역 강조·주변 어둡게·카드를 옆에, 끝날 때까지 스크롤 고정) · [x] I2 훈련 문구 "상위 N마리 포켓몬의 평균 레벨까지"(balance) · [x] I3 조우 복합 타입 가로 1행 · [x] I4 부대마다 [레벨순] 정렬, 대기는 레벨순 표시, "여러 마리 옮기기"(골라서 부대·새 부대·대기·훈련으로 한 번에) · [x] I5 수도 함락 카운트다운 팝업(내 수도 상실·상대 수도 점령, 큰 숫자+점, 상단 바 남은 개월 배지) · [x] I6 승리·패배 팝업(정복 승리·정복 패배·수도 상실 패배·기한 점수 승리/패배, 애니메이션; `?debug=ending` 미리보기)
### 11C 전투 화면
- [x] B1 고른 역할: 강조색 채움·이중 테두리·✓(두 테마, 대비 테스트) · [x] B2 역할 효과 설명(balance에서 생성) · [x] B3 "가한 피해량/받은 피해량" + 아군 합계 대비 비율 막대(실제 HP) · [x] B4 진형 칸 포인터 드래그(마우스·터치 e2e, 누르기 선택은 유지)
### 11D 규칙
- [x] R1 초전설 퀘스트 보상 Lv70 (`quests.questRewardLevel`; 레드 챔피언 보상은 `rewardLevel` 50 유지)
### Checkpoint 11
- [x] 스크린샷 `docs/screenshots/phase11/` 01~13 → head 보고 후 멈춤

## Phase 12 — 전설·초전설 전용 기술과 연출 (`tasks/plan-phase12.md`, 설계 `docs/design/10-legend-moves-cutin-plan.md`)
### 12R Codex 리뷰 #8
- [x] #8-1 드래그가 진행 중이면 다른 포인터의 pointerdown 무시(e2e: 두 번째 손가락이 빼앗지 못함)
- [x] #8-2 제3 진영이 먼저 함락한 상대 수도를 빼앗아도 남은 기한으로 카운트다운 팝업(중복 없음, 사이에 탈환되면 없음)
- [x] #8-3 팝업을 닫을 때 원래 컨트롤이 사라졌거나 비활성이면 상단 바의 살아 있는 버튼으로 포커스(e2e)
- [x] #8-4 이동 대상으로 고른 포켓몬을 출전 취소·추천 배치하면 선택 해제, 없는 이동 대상 안전 처리(e2e)
- [x] #8-5 Nit 지역 카드: GIF가 없거나 못 불러오면 정지 스프라이트(e2e: GIF 요청 차단)
- [x] #6·#7 남은 확인: 실제 Chromium E2E로 실행(모달 포커스 `layout.spec`, 두 번째 포인터 `drag-saves.spec`). 4개 새 E2E는 수정 전 코드에서 실패 확인
### 12D 디자인·플레이 피드백
- [x] D1 "지역 선택" 머리띠(타이틀 남색·노랑·파랑), 저장이 있을 때만 이어하기, 📂 한국어 파일 버튼 · [x] D2 지역 카드 플레이 방식 한 줄 · [x] D3 스타팅 아래 [게임 시작]+"표준 36개월 · 노말" 요약, 판 길이·난이도 옆, 시드는 상세 옵션, 능력의 "대신 …" 대가 ⚠️ 표시 · [x] D4 첫 목표 카드(튜토리얼 뒤, 잡으면 포켓몬·도감·몬스터볼 변화) · [x] D5 정렬 목록 타입 1행 · [x] D6 역할 설명 줄 단위 · [x] D7 봉기 쿨다운 4개월(`uprising.cooldownMonths`)·휴전 2개월 + sim 재측정(`docs/reports/2026-12-05-d7-uprising-cycle.md`)
### L 전설 기술·연출
- [x] L1 컷인 프로토타입(`<CutIn>` CSS 오버레이, 공식 일러스트 9장 동봉·출처, `?debug=cutin` 9종×1·2·4배속, 적군 쪽 반전, 일시정지·재개, 강한 연출 줄이기·reduced-motion 0.4초 페이드; e2e 1.0초·0.5초·토스트) · [x] L2 로그 연동(`timeline.ts` 표시 타임라인: 컷인 정지 구간, 첫 사용 1.0초·반복 0.4초(설정), 2배속 절반, 4배속 토스트만; `content/presentation.json` 등급; 설정 "전투 연출"; 단위: 최종 HP = hpEnd, e2e `?debug=battle&cutin=1`) · [x] L3 원시 기능 1차(`legend-moves.json` 스키마·로더, `shapes.ts` P1 형태·P9 방향, P2 HP 비례 위력, P7 돌진(경로 관통)·은신, P8 채널(무작위 칸 재선택)·지연, 새 이벤트 channel·delayed·teleport·status; 시나리오 9개, 결정성, 10:10 50ms 미만; 일반 전투 해시 불변) · [x] L4 원시 기능 2차(P3 정지, P4 회복(자신·범위 아군·최저 HP 1명, 필요할 때만), P5 버프·디버프(같은 종류는 갱신), P6 도발; 틱 순서 고정: 상태 종료 → 예약 타격 → 속도순 행동, 기술 안: 피해 → 정지 → 도발 → 버프·디버프 → 회복; 시나리오 5개) · 전설 A/B 벤치는 L5 데이터 후 · [x] L5 데이터·이펙트(이펙트: 범위 바닥 표시·지연 경고·채널, 상태 아이콘, 은신 반투명, 전설 ×1.5·초전설 ×2 입자와 시전 섬광, 이펙트 갤러리 전설 열; 데이터: 해석 확정된 썬더·앤테이·레지아이스·라티오스 + 데이터=초안 테스트, 전설 A/B 벤치 `docs/reports/2026-12-05-legend-ab-bench.md`; 결정 기록 2026-12-06 반영: 23종 전부(신오 포함), 초전설 기술 18개 컷인, 엔테이 신속→대격분·쿨다운 37틱 통일, 레지아이스 도발 5초, 형태 기술 정체·제어기 연사 수정) · [x] L6 AI·해설·성능(예측: 형태별 기대 명중·채널, 정지·회복 근사, 전설 전투는 모의 1회 우선; 전설 전투 예측 적중 썬더 71→83%, 라티오스 70→77%, 일반 전투 정확도 변화 없음(전쟁 92.5%·리그 91.5%); 해설: 회복량·막은 피해; 배속·건너뛰기 e2e, FPS 30(헤드리스 소프트웨어 WebGL))
### Checkpoint 12
- [x] 스크린샷 `docs/screenshots/phase12/` 01~09, 벤치 `docs/reports/2026-12-05-legend-ab-bench.md` → head 보고 후 멈춤

## Phase 13 — 일곱 번째 플레이테스트 (`tasks/plan-phase13.md`, `spec/SPEC-delta-playtest7.md`)
### 13A 규칙·데이터
- [x] C7 금빛–노랑 경로 삭제, 수도끼리 직접 잇는 경로 금지(콘텐츠 검증), 옛 세이브(육로 이동은 그 달에 끝나 경로 위 부대 없음) + playtest7 세이브 로드 회귀; 발견 버그: 소봉기 레벨 소수(49.95) → 세이브 거부, 생성 반올림 + 로드 시 복구
- [x] C2 원티드 ×5(`capture.wantedWeight`), 무작위 조우 이벤트는 원티드가 있는 거점·종에서 출현표 가중치로(없으면 전과 같이), AI 같은 규칙(같은 생성 함수)
- [x] C3 연구시설: 돌 대체 1500→500(레벨마다 −200, `evolution.stoneAlternativeDiscountPerResearchLevel`), 호연은 거점 레벨업 −10%/레벨(`regions.hoenn.researchNodeDiscount`); 규칙·AI·UI(건물 카드 지금/다음, 자원 도움말, 진화 문구, 거점 버튼) 모두 balance에서
- [x] C1 출현표 매핑 보강 + 전후 표
- [x] C1 추가 결정: 빈티나·니로우·델빌 야생, 선물·화석 포켓몬을 받는 거점에 1%(`content/gift-encounters.json`, `capture.giftEncounterPercent`)
### 13B UI
- [x] C4 이상한 사탕 여러 개 · [x] C6 경위 화면 + 결정적 전투 다시보기
### 13C 소리
- [x] C5 오디오 동봉·설정 · [x] 전설 울음소리 · [x] 상황별 BGM
### 13R Codex #9 (Phase 12 리뷰)
- [x] #9-1 체력 보존 후퇴 중 전설 기술도 전설 실행기로(형태·효과 유지)
- [x] #9-2 도발이 전설 기술의 모든 형태(범위·전체·무작위)에 적용
- [x] #9-3 해설: 공격 디버프는 방어가 아님, 갱신은 1회, 회복은 여러 시전자를 나눠 표시
- [x] #9-4 컷인 중 4배속 전환 → 홀드 즉시 종료, 배너는 토스트로
- [x] #9-5 상태·예약 공격 경고를 화면 낭독기 문장으로(aria-live)
- [x] #9-6 Nit 첫 목표는 포획 성공 이벤트로 완료

## Phase 14 (`tasks/plan-phase14.md`, `spec/SPEC-delta-playtest8.md`, Codex #10)
### 14R
- [x] I1 다시보기 세이브 검증(불러올 때 손상 다시보기 삭제·안내, 리듀서는 안내)
- [x] I2 / R10 다시보기 원래 결과 요약(승자·틱·로그 다이제스트), 다르면 안내
- [x] I3 / R10 선물 레벨은 진영 레벨(originalLevel 표시용), 아기 3종 제외
- [x] I4 이상한 사탕 선택기 포커스·Esc
- [x] Nit: N2 낭독 줄 우선순위·버리지 않음, N5 연구소 가격 헬퍼 하나, N6 바닷길 검사, N7 경위 표·닫기 버튼, N8 주석 (N1은 S2, N4는 의도)
### 14S
- [x] S1 BGM 준비 창부터 + 상황별 매핑(곡 출처는 새 호스트 승인 대기, 지금은 대체곡) · [x] S2 울음소리 한 번만 · [x] S3 여러 부대 방어 문구
### 14N
- [x] N1 지역 데이터 · [x] N2 연결 · [x] N3 리그 · [x] N4 전설 · [x] N5 지도·카드(지도 배경은 사용자 업로드 대기) · [x] N6 4진영 AI · [x] N7 임시 트레이너 · [x] N8 세이브
### Checkpoint 14 → 보고하고 멈춤 (`docs/reports/2026-12-07-phase14-sinnoh.md`)

## Phase 15 (`tasks/plan-phase15.md`, `spec/SPEC-delta-sinnoh-trainers.md`)
- [x] M1 신오 지도 배경(사용자 업로드, 출처 기록)
- [x] T4 아르세우스(심판의 뭉치: 상성 무시 ×1, 창조신의 가호: 아군 전원 20%) · 컷인·울음소리
- [x] T5 화룡점정: 최후방 적으로 돌진 + 1.5초 무적, A/B 재측정
- [x] T1 광휘/빛나: 시작(스타팅+찌르꼬), 선택 받은 자(단계 보상·선택 팝업·AI 우선순위), 8세대 6종
- [x] T1 창조신의 시련(4전설 부대, 이웃 거점에서 단 한 번, 쓰러뜨린 수별 보상 선택, 고유성)
- [x] T2 난천: 고정 6마리, 딥상어동 계열 경험치 +50%, 신오의 수호자(태홍 → 기라티나 연전)
- [x] T3 임시 디아루가 퀘스트 제거, 펄기아·기라티나 대봉기 후보 제외
- [x] AI 신오 트레이너 퀘스트, 4진영 sim 재측정
### Checkpoint 15 → 스크린샷과 함께 보고하고 멈춤
