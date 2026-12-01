# Implementation Plan: POKE-WAR V1 — 빌드 1~3단계 (플레이 가능한 전투 데모까지)

Source spec: `spec/SPEC.md` (V1 확정), `spec/capability-map.md` (확정)
적용 스킬: `planning-and-task-breakdown`
작업 목록: `tasks/todo.md` (이 문서는 개요, 상세 수용 기준은 todo에 있다)

## Overview
개발 순서 1~3단계를 작업 단위로 나눈다.
- 1단계: 콘텐츠·코어
- 2단계: 경제·포켓몬 보유
- 3단계: 전투·연출

3단계가 끝나면 "새 게임 → 달 진행 → 포획·육성 → 10마리 부대 편성 → 격자 전투를 계산하고 연출로 재생"까지 되는 **플레이 가능한 데모**가 나온다. 4~8단계(리그, 정복, 분란, 트레이너, AI, 저장 정식화, 신오)는 데모를 검토한 뒤 별도 계획으로 세운다.

## Architecture Decisions
- **헤드리스 코어:** `src/core`, `src/systems`, `src/ai`는 DOM, React, Pixi를 import하지 않는다. Node에서 `npm run sim`으로 그대로 돌아가야 한다.
- **결정성:** 직렬화 가능한 시드 RNG 하나를 `GameState`에 담는다. 같은 시드와 같은 명령 열이면 상태가 같다. `Math.random`은 금지.
- **명령 → 턴 파이프라인:** UI와 AI는 모두 `Command`를 발행한다. `advanceTurn(state, content)`이 시스템을 정해진 순서로 호출한다.
- **콘텐츠는 빌드 타임에 생성한다:** PokeAPI 응답은 `.cache/`(gitignore)에 캐시한다. 산출물은 `content/generated/*.json`으로 커밋한다. 한국어 이름은 PokeAPI의 `ko` 언어 항목을 쓴다. 1~4세대(493종)를 미리 생성해 둔다(신오 대비).
- **전투 계약을 먼저 정한다:** 전투 로그 형식(`BattleSetup`, `BattleLog`)을 `spec/SPEC-battle.md`로 먼저 정하고 head 세션 검토를 받는다. 그 뒤 `battle`과 `battle-view`를 병렬로 진행할 수 있다.
- **수치는 `content/balance.json`에만 둔다.**

## Task List (요약 — 상세는 `tasks/todo.md`)
### Phase 1: Foundation (1단계: `content` + `sim-core`)
- [x] T1 프로젝트 스캐폴드 (Vite + React + TS strict + Vitest + ESLint)
- [x] T2 시드 RNG와 코어 타입 골격
- [x] T3 콘텐츠 스키마(zod)와 로더, 테스트용 미니 팩
- [x] T4 `content:build` ①: 종 데이터 (1~4세대)
- [x] T5 `content:build` ②: 대표 기술 표와 기술 데이터 (사거리·쿨타임·범위 파생)
- [x] T6 지역 그래프 작성 (관동·성도·호연 각 7거점) + 출현표 추출
- [x] T7 게임 생성과 월 턴 파이프라인 골격
- [x] T8 상태 직렬화 왕복 (스키마 버전)
- [x] T9 헤드리스 `sim` 러너 + 최소 UI (새 게임 → 지도 목록 → 다음 달)
### Checkpoint 1 → head 세션에 보고, 검토 후 진행

### Phase 2: Economy & Roster (2단계: `economy` → `roster`)
- [x] T10 자원 수입과 열매 유지비
- [x] T11 수도 건물 (레벨 1~5, 배지 해금 게이트)
- [x] T12 포켓몬 개체 모델과 능력치 계산, 보유 상한, 시작 포켓몬 지급
- [x] T13 포획 (월 3회 조우, 야생 레벨 보정, 랜덤 확정 포획 이벤트)
- [x] T14 경험치·레벨·진화 (원작 경험치 그룹, 돌·교류 진화)
- [x] T15 체력 지속·회복과 훈련장 경험치
### Checkpoint 2 → head 보고

### Phase 3: Battle & Battle View (3단계: `battle` + `battle-view`)
- [ ] T16 `spec/SPEC-battle.md` 초안 + 전투 계약 타입 → **head 검토 게이트**
- [ ] T17 타입 상성표와 데미지 공식
- [ ] T18 격자 틱 시뮬레이션 (이동, 사거리, 쿨타임, 범위, 역할·작전, 종료 조건)
- [ ] T19 전투 결과 반영 (HP 지속, 경험치, 긴장도 카운터) + 개발용 모의 전투 명령
- [ ] T20 battle-view: Pixi 장면, 격자, 스프라이트, 이동 트윈, 재생 컨트롤
- [ ] T21 타입별 기술 이펙트 (근접·투사체·범위, 자체 제작)
- [ ] T22 전투 전 화면 (10마리 선택, 진형 배치, 역할·작전) + 데모 흐름 + Playwright 스모크
### Checkpoint 3 (데모) → head 보고 → 리뷰 세션 검토

## 병렬화
- T4·T5·T6(콘텐츠 빌드)는 T7·T8(코어)과 병렬로 진행할 수 있다. 공통 의존은 T3 스키마다.
- T20·T21(연출)은 T16 계약이 승인되면 T17·T18과 병렬로 진행할 수 있다.
- 지금은 개발 세션 하나가 순서대로 진행하는 것을 기본으로 한다. 세션을 늘릴지는 head가 판단한다.

## Risks and Mitigations
| Risk | Impact | Mitigation |
| --- | --- | --- |
| PokeAPI 속도 제한·장애 | Med | 응답 캐시(`.cache/`), 요청 간격 두기, 산출물 커밋(런타임 비의존) |
| 출현표가 거점과 1:1로 맞지 않음(장소 이름 불일치, 데이터 누락) | Med | 거점 ↔ location-area 매핑 파일을 수작업으로 두고, 누락 거점은 수작업 출현표로 보충 |
| PokeAPI에 접촉(contact) 여부 정보가 없음 | Low | 물리기는 기본 근접으로 두고, 비접촉 물리기 목록을 덮어쓰기 파일로 관리 |
| 10:10 전투 밸런스·가독성 | High | 수치는 전부 `balance.json`. 헤드리스 대량 시뮬레이션으로 승률과 전투 시간 측정 |
| 내장 GPU에서 Pixi 성능 | Med | 파티클 수 상한, 스프라이트 텍스처 캐시, 저사양 모드 플래그 |
| 외부 스프라이트를 못 불러옴(오프라인, 주소 변경) | Low | 아이콘으로 대체 표시. 스프라이트 URL은 콘텐츠 팩에만 둔다 |
| 범위 확장(V2 기능이 끼어듦) | Med | 기획서에 없는 기능은 Ask first. 아이디어는 SPEC의 Deferred 목록에 적는다 |

## Open Questions
- 없음 (차단 요소 없음). 트레이너 확정본은 사용자가 작성 중이며, 1~3단계는 초안 데이터로 충분하다.
