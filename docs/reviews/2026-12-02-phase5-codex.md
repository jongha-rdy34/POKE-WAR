# POKE-WAR Phase 5 코드 리뷰 — 2026-12-02

적용 스킬: using-agent-skills · code-review-and-quality · security-and-hardening · performance-optimization · test-driven-development · code-simplification

**Request changes** · Critical 0 · Important 4 · Nit 2

대상: `claude/engineering-agent` @ `0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728`. 로컬 GitHub 프록시 연결이 실패해 이전 로컬 커밋 `7091437`의 아카이브에 GitHub 비교 결과를 적용해 격리 실행본을 만들었다. 변경 파일 137개의 Git blob SHA가 전부 원격과 일치했다. 실행본은 파일 기준 재구성이며 로컬 Git checkout은 성립하지 않았다.

## 검증

| 명령 | 결과 |
| --- | --- |
| `npm ci --fetch-retries=0` | 통과. 패키지 200개 설치 |
| `npm run verify` | Git Bash의 Windows 파일 매핑 권한 오류로 중단. 하위 명령을 개별 실행 |
| `npm run test:coverage` | 기본 Vitest fork worker 기동 실패. 스레드 2개로 재시도해 396/402 통과. 실패 6개 중 4개는 sim 테스트의 `spawnSync EPERM`, 2개는 중복된 전투 시간 테스트(평균 53.09ms, 54.56ms) |
| `npm run typecheck`, `npm run lint`, `npm run build` | 모두 통과. 빌드에서 엔트리 청크 913.76 kB(191.35 kB gzip) 경고 |
| `npm run test:e2e -- --trace off` | Chromium 설치 확인. Playwright 명령은 `spawn EPERM`으로 테스트 실행 전 중단 |
| `npm run sim -- --seed 1 --turns 36 --check-determinism` | 통과. 결정성 true, 해시 `1a0bf3cfca09c5ad`, 불변식 위반 0, 가장 느린 턴 122.19ms |
| `npm run sim -- --battle-bench` | 통과. 단독 재실행 전쟁 평균 9.13ms/최대 44.78ms, 평균 413틱, 시간 제한 3.0%, 물리 승률 59.0%. 동시 실행 시 전쟁 최대 93.76ms. 단독 실행에서 요청 범위 충족 |
| Headless 저장 왕복 프로브 | 18개월 → 저장·로드 → 18개월 상태가 연속 36개월과 깊은 비교 일치. 이 프로브에는 AI 의사결정 루프를 포함하지 않음 |

스레드 1개로 다시 실행하고 하위 프로세스를 띄우는 `tests/sim.test.ts`만 제외한 결과 **398/398 통과**, 라인 커버리지 **98.94%**, 설정된 커버리지 기준 통과. 이 실행에서는 두 전투 속도 테스트도 통과했다. 제외한 통합 경로의 결정성은 위 sim 명령을 직접 실행해 확인했다.

### 변이 6종

격리 실행본에서 한 번에 한 변이를 적용하고 해당 Vitest 파일을 스레드 1개로 실행했다. 파일 원본을 각 실행 직후 복원했다.

| 변이 | 탐지한 테스트 |
| --- | --- |
| 점령지 주둔 완화 제거 | 안정도 주둔 및 능력 우선순위 |
| 실버 평화 회복 보정 제거 | 안정도 트레이너 능력 보정 |
| 리그도 긴장도 누적 | 전투 결과의 리그 제외 |
| 소봉기 40 임계값을 초과 조건으로 변경 | 소봉기 임계값 및 휴전 |
| 레드 아지트 출현 한 달 지연 | 레드 퀘스트 |
| 연구 시설 임계값을 초과 조건으로 변경 | 비주기·마적 등 퀘스트 |

## CX 확인표

| 항목 | 결과 |
| --- | --- |
| 관장 패널티 면제 범위 | 확인. 관장만 면제하고 연전에는 패널티 적용. [src/systems/league/challenge.ts:70](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/league/challenge.ts#L70) |
| 볼트태클 | 확인. 플래그 제거와 돌진·공격의 이벤트 인접성 단언. [tests/systems/battle/partner-pikachu.test.ts:75](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/tests/systems/battle/partner-pikachu.test.ts#L75) |
| 세이브 수치와 경험치 | 확인. `MAX_VALUE=1e9`와 경험치 구간 대조. 퀘스트 정합성은 I4 참조. [src/core/serialize.ts:21](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/core/serialize.ts#L21) · [src/systems/save.ts:67](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/save.ts#L67) |
| 수비대 | 확인. 레벨 비율 1.0. [content/balance.json:440](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/content/balance.json#L440) |
| 도감과 점수 | 확인. `Faction.dex`를 보존하고 점수에 종 수 반영. [src/systems/roster/pokemon.ts:11](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/roster/pokemon.ts#L11) · [src/systems/conquest/victory.ts:14](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/conquest/victory.ts#L14) |
| 판 길이 경험치 | 확인. 길이별 설정을 전투 경험치에 적용. 현재 세 기본값 1.0. [src/systems/battle/apply.ts:15](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/battle/apply.ts#L15) · [content/balance.json:385](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/content/balance.json#L385) |

## Important

### I1. 로켓단 아지트 승리 부대가 해산된다

[src/systems/conquest/invade.ts:143](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/conquest/invade.ts#L143)에서 아지트 진압 성공도 일반 점령으로 처리한다. 아지트는 원래 소유권을 유지하므로 [src/systems/conquest/invade.ts:148](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/conquest/invade.ts#L148)의 이전 소유자가 공격자 자신이다. 도착 위치를 바꾼 직후 기존 수비 부대를 제거하면서 승리 부대도 해산한다.

재현: `node docs/reviews/probes/phase5-hideout.ts`. 레드가 무지개시티 아지트를 진압한 뒤 거점 소유권과 아지트 제거는 정상이나 `Winning squad retained: false`가 나온다. 소유권이 바뀌는 경우에만 이전 진영 부대 제거와 본대 재배치를 수행하고, 아지트 진압 후 승리 부대가 살아 있는지 단언한다.

### I2. 아지트 출현에 실패해도 레드 퀘스트가 진압으로 진행된다

[src/systems/trainers/quests.ts:98](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/trainers/quests.ts#L98)에서 타 진영이 소유하거나 다른 세력이 점거 중인 목표를 거른다. [src/systems/trainers/quests.ts:122](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/trainers/quests.ts#L122)는 실제 출현 수와 무관하게 단일 출현 플래그를 설정하고, 이후 아지트가 0개면 완료 처리한다. 두 거점이 타 진영 소유인 상태를 프로브에 넣으면 `Hideout step advanced without either victory: true`가 나온다. 두 거점에 각각 미출현·대기·진압 상태를 기록하고, 목표가 잠긴 경우 규칙에 맞게 재시도하거나 승인된 대체 목표로 진행하도록 설계한다.

### I3. 아지트에 반란이나 소봉기가 겹칠 수 있다

아지트는 거점 소유권을 보존한다. [src/systems/unrest/rebels.ts:68](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/unrest/rebels.ts#L68)와 [src/systems/unrest/uprising.ts:54](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/unrest/uprising.ts#L54)는 후보에서 수비 부대와 수도를 걸러도, 이미 세력이 있는 거점을 거르지 않는다. 아지트가 있는 무지개시티가 해당 진영의 유일한 적격 거점이 된 상태에서 임계값을 넘기면 두 세력이 같은 위치에 기록될 수 있다. 이는 [src/systems/save.ts:101](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/save.ts#L101)의 불러오기 불변식에도 어긋난다. 대봉기 후보와 같이 모든 기존 세력 거점을 제외하고, 아지트 활성 상태에서 반란·소봉기와 저장 왕복이 함께 동작하는 경계 테스트를 둔다. 이 조합은 정적 추적으로 확인했다.

### I4. 퀘스트 세이브 검증이 진행 단계와 증거를 연결하지 않는다

[src/systems/save.ts:121](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/save.ts#L121)는 단계 번호·완료 플래그·보스 및 아이템의 전역 존재만 확인한다. 이전 단계에 필요한 리그 진행, 해당 퀘스트의 보스 목록, 아이템 소비 이력과 진행 상태 사이의 일관성은 확인하지 않는다. 퀘스트가 있는 트레이너의 진행 레코드가 비어 있는 경우도 통과한다. 불러오기 검증을 퀘스트 정의와 연결하고, 되돌릴 수 있는 조건은 현재 상태 대신 직렬화된 완료 증거로 검증한다. 런타임에서는 정상 저장 왕복만 실행했다.

## Nit

- **N1 — 성능 테스트 중복.** [tests/systems/battle/simulate.test.ts:150](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/tests/systems/battle/simulate.test.ts#L150)와 [tests/systems/battle/simulate.test.ts:194](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/tests/systems/battle/simulate.test.ts#L194)가 시드·반복 횟수·시간 단언까지 같다. 테스트 목록에 같은 실패가 두 건으로 나온다. 한 검증으로 합친다.
- **N2 — 능력 데이터화 예외.** 휘웅·봄이의 면제와 자동 클리어는 [src/systems/league/challenge.ts:53](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/league/challenge.ts#L53)와 [src/systems/league/challenge.ts:70](https://github.com/jongha-rdy34/POKE-WAR/blob/0ff3cdf6cd1654a9e7951fdcb7163c0e330c0728/src/systems/league/challenge.ts#L70)에서 능력 ID를 직접 비교하며, `balance.trainers.brendan`은 비어 있다. 수치 조정 항목과 함께 이 분기도 능력 데이터에서 읽게 하면 7종의 설정 진입점이 일치한다.

## 긍정적 확인과 남은 범위

- 긴장도는 전쟁 결과만 누적하고 리그 제외 변이를 테스트가 잡았다. 주둔 완화와 실버 보정도 각각 독립적으로 탐지됐다.
- 퀘스트 보상·챔피언 보상은 등록부를 조회하고, 대봉기 후보도 이미 소유한 전설을 제외한다. 로스터 상한은 일반 포켓몬에 적용되며, v8→v9→v10→v11 이전 경로가 있다.
- 봉기를 마지막으로 진압해도 긴장도는 25만 감소한다. 다음 월말에도 임계값 이상이면 재발할 수 있다. 고정 보스 위치와 시드 기반 호연 보스 선택은 확인했으며, 변화한 영토 그래프에서 모든 트레이너의 실제 이동 경로를 전수 실행하지는 않았다.
- 기존 퀘스트 테스트는 7종 경로를 다루지만 레드 아지트 테스트는 반란 목록을 직접 비우고, 보스 도전 테스트는 본대를 목표에 직접 배치한다. 이번 프로브는 아지트의 실제 승리 처리까지 실행했다. Windows 실행 제약으로 표준 `verify`와 E2E 통과는 확인되지 않았다.
